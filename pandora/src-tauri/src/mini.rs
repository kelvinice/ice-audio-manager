//! The mini player (plan F3): a small always-on-top window (`mini.html`, `MiniPlayer.svelte`) with the cover, title
//! and transport. Playback stays in the main window; the two talk through `mini://*/v1` events (`lib/miniBridge.ts`).
//! Created on demand and destroyed on close, so it costs nothing while it is off.

use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, WebviewUrl, WebviewWindowBuilder};

pub const LABEL: &str = "mini";
/// Logical size; the UI is laid out for exactly this.
const WIDTH: f64 = 360.0;
const HEIGHT: f64 = 96.0;
/// Gap from the work area's bottom-right corner, logical pixels.
const MARGIN: f64 = 24.0;

/// Opens the mini player, or closes it when it is open. Returns whether it is open now. Call it off the main thread
/// (an async command or a spawned task): `build()` deadlocks WebView2 from a sync command or an event handler.
pub fn toggle(app: &AppHandle) -> Result<bool, String> {
    if let Some(win) = app.get_webview_window(LABEL) {
        win.close().map_err(|e| e.to_string())?;
        return Ok(false);
    }
    let win = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("mini.html".into()))
        .title("Pandora mini player")
        .inner_size(WIDTH, HEIGHT)
        .resizable(false)
        .maximizable(false)
        .minimizable(false)
        .decorations(false)
        .shadow(true)
        .always_on_top(true)
        .skip_taskbar(true)
        .focused(false)
        .visible(false)
        .background_color(tauri::window::Color(11, 13, 20, 255))
        .build()
        .map_err(|e| e.to_string())?;
    // Bottom-right of the work area the main window is on (the UI may move it to where it was last).
    let monitor = app.get_webview_window("main").and_then(|m| m.current_monitor().ok().flatten());
    if let Some(monitor) = monitor.or_else(|| win.primary_monitor().ok().flatten()) {
        let area = monitor.work_area();
        let scale = monitor.scale_factor();
        let x = area.position.x + area.size.width as i32 - ((WIDTH + MARGIN) * scale) as i32;
        let y = area.position.y + area.size.height as i32 - ((HEIGHT + MARGIN) * scale) as i32;
        let _ = win.set_position(PhysicalPosition::new(x, y));
    }
    win.show().map_err(|e| e.to_string())?;
    Ok(true)
}

/// Closes the mini player if it is open (Pandora is quitting or its main window really closes).
pub fn close(app: &AppHandle) {
    if let Some(win) = app.get_webview_window(LABEL) {
        let _ = win.close();
    }
}

/// The mini window is gone: tell the main window to stop sending it updates.
pub fn closed(app: &AppHandle) {
    let _ = app.emit_to("main", "mini://closed/v1", ());
}
