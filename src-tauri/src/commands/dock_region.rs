use std::ffi::c_void;

type Handle = *mut c_void;

#[link(name = "gdi32")]
unsafe extern "system" {
    fn CreateRectRgn(left: i32, top: i32, right: i32, bottom: i32) -> Handle;
    fn CreateEllipticRgn(left: i32, top: i32, right: i32, bottom: i32) -> Handle;
    fn CombineRgn(dest: Handle, first: Handle, second: Handle, mode: i32) -> i32;
    fn DeleteObject(object: Handle) -> i32;
}

#[link(name = "user32")]
unsafe extern "system" {
    fn SetWindowRgn(window: Handle, region: Handle, redraw: i32) -> i32;
}

#[derive(serde::Deserialize)]
pub struct DockRegion {
    left: i32,
    top: i32,
    right: i32,
    bottom: i32,
    #[serde(default)]
    ellipse: bool,
}

impl DockRegion {
    /// Clip to the window's drawable area (`top >= min_top`). `None` when
    /// nothing visible is left: an inverted or off-screen rect would make
    /// `CombineRgn` report an empty union, which the webview would then retry.
    fn clipped(&self, width: i32, height: i32, min_top: i32) -> Option<Self> {
        let (width, height) = (width.max(0), height.max(0));
        let min_top = min_top.clamp(0, height);
        let left = self.left.clamp(0, width);
        let top = self.top.clamp(min_top, height);
        let right = self.right.clamp(0, width);
        let bottom = self.bottom.clamp(min_top, height);
        (right > left && bottom > top).then(|| Self { left, top, right, bottom, ellipse: self.ellipse })
    }
}

/// Keep only what the window can actually show, in window coordinates.
pub(crate) fn clip_regions(regions: Vec<DockRegion>, width: i32, height: i32) -> Vec<DockRegion> {
    clip_regions_with_min_top(regions, width, height, 0)
}

/// Clip regions while also excluding a top non-client guard strip (`min_top`).
pub(crate) fn clip_regions_with_min_top(
    regions: Vec<DockRegion>,
    width: i32,
    height: i32,
    min_top: i32,
) -> Vec<DockRegion> {
    regions.into_iter().filter_map(|region| region.clipped(width, height, min_top)).collect()
}

/// Union the rectangles / ellipses into one region and hand it to the window.
/// Windows owns the region after a successful `SetWindowRgn`.
///
/// `enforce_frameless` runs both BEFORE `SetWindowRgn(..., 1)` (which triggers
/// a synchronous `WM_NCPAINT` inside Win32) and AFTER, so any caption style
/// bits WebView2/Tao exposed are stripped before Windows repaints.
pub(crate) fn apply_hit_region<F>(
    hwnd: Handle,
    regions: &[DockRegion],
    mut enforce_frameless: F,
) -> Result<(), String>
where
    F: FnMut(),
{
    if regions.is_empty() || regions.len() > 256 {
        return Err("Invalid hit region".into());
    }
    enforce_frameless();
    const RGN_OR: i32 = 2;
    unsafe {
        let union = CreateRectRgn(0, 0, 0, 0);
        if union.is_null() {
            return Err("Could not allocate region".into());
        }
        for r in regions {
            let part = if r.ellipse {
                CreateEllipticRgn(r.left, r.top, r.right, r.bottom)
            } else {
                CreateRectRgn(r.left, r.top, r.right, r.bottom)
            };
            let ok = !part.is_null() && CombineRgn(union, union, part, RGN_OR) != 0;
            if !part.is_null() {
                DeleteObject(part);
            }
            if !ok {
                DeleteObject(union);
                return Err("Could not combine regions".into());
            }
        }
        if SetWindowRgn(hwnd, union, 1) == 0 {
            DeleteObject(union);
            return Err("Could not apply region".into());
        }
    }
    enforce_frameless();
    Ok(())
}

#[tauri::command]
pub fn set_dock_hit_region(
    window: tauri::WebviewWindow,
    regions: Vec<DockRegion>,
) -> Result<(), String> {
    if window.label() != "dock" {
        return Err("Invalid Dock hit region".into());
    }
    let hwnd = window.hwnd().map_err(|error| error.to_string())?.0;
    let size = window.outer_size().map_err(|error| error.to_string())?;
    let regions = clip_regions(regions, size.width as i32, size.height as i32);
    apply_hit_region(hwnd, &regions, || {
        if let Err(error) = super::system::enforce_frameless_window(&window) {
            eprintln!("Flank: could not enforce frameless Dock window: {error}");
        }
    })
}

#[tauri::command]
pub fn set_dock_panel_hit_region(
    window: tauri::WebviewWindow,
    regions: Vec<DockRegion>,
) -> Result<(), String> {
    if window.label() != "dock-panel" {
        return Err("Invalid Dock panel hit region".into());
    }
    let hwnd = window.hwnd().map_err(|error| error.to_string())?.0;
    let size = window.outer_size().map_err(|error| error.to_string())?;
    let scale_factor = super::system::native_window_scale_factor(&window)?;
    // Always exclude the top 32px logical strip on the panel window: the paper
    // is vertically centred well below it, and keeping `y < top_chrome_guard`
    // outside the HRGN makes it impossible for Win32 non-client caption repaints
    // to ever appear during note switches or focus transitions.
    let top_chrome_guard = (32.0 * scale_factor).round() as i32;
    let clipped = clip_regions_with_min_top(
        regions,
        size.width as i32,
        size.height as i32,
        top_chrome_guard,
    );
    apply_hit_region(hwnd, &clipped, || {
        if let Err(error) = super::system::enforce_frameless_window(&window) {
            eprintln!("Flank: could not re-assert frameless panel: {error}");
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rect(left: i32, top: i32, right: i32, bottom: i32) -> DockRegion {
        DockRegion { left, top, right, bottom, ellipse: false }
    }

    fn bounds(region: &DockRegion) -> (i32, i32, i32, i32) {
        (region.left, region.top, region.right, region.bottom)
    }

    #[test]
    fn clips_regions_to_the_window_and_drops_what_falls_outside() {
        let clipped = clip_regions(vec![rect(-30, 100, 60, 226), rect(200, 200, 260, 300), rect(10, 10, 4, 40)], 104, 720);
        // A card extended past the screen edge keeps only its visible part;
        // a rect beyond the window and an inverted one are dropped.
        assert_eq!(clipped.len(), 1);
        assert_eq!(bounds(&clipped[0]), (0, 100, 60, 226));
    }

    #[test]
    fn keeps_what_is_inside_and_clips_only_the_overhang() {
        let clipped = clip_regions(vec![rect(60, 100, 146, 226), rect(40, 560, 80, 600)], 104, 720);
        // A card overhangs the screen edge by design; only the on-window part is a hit area.
        assert_eq!(clipped.len(), 2);
        assert_eq!(bounds(&clipped[0]), (60, 100, 104, 226));
        assert_eq!(bounds(&clipped[1]), (40, 560, 80, 600));
    }

    #[test]
    fn excludes_the_top_chrome_guard_for_panel_regions() {
        // Full-window region starting at top=0 is clamped to the scaled 32px guard (48px at 150% DPI),
        // while a strip wholly inside the guard is dropped.
        let clipped = clip_regions_with_min_top(
            vec![rect(0, 0, 804, 1080), rect(0, 0, 804, 32)],
            804,
            1080,
            48,
        );
        assert_eq!(clipped.len(), 1);
        assert_eq!(bounds(&clipped[0]), (0, 48, 804, 1080));
    }

    #[test]
    fn a_window_without_size_keeps_nothing() {
        assert!(clip_regions(vec![rect(0, 0, 10, 10)], 0, 0).is_empty());
    }

    #[test]
    fn accepts_the_webview_payload_shape() {
        let regions: Vec<DockRegion> = serde_json::from_str(r#"[{"left":50,"top":128,"right":434,"bottom":622,"ellipse":false},{"left":40,"top":560,"right":80,"bottom":600,"ellipse":true}]"#).unwrap();
        assert_eq!(regions.len(), 2);
        assert!(regions[1].ellipse);
        assert!(!regions[0].ellipse);
    }
}
