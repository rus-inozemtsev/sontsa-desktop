//! @see https://doc.rust-lang.org/cargo/reference/build-scripts.html#rustc-link-arg

/// Prepares the resources of the app.
///
/// - on macOS — lets the app start on the versions of the system without ScreenCaptureKit
fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        println!("cargo:rustc-link-arg=-Wl,-weak_framework,ScreenCaptureKit");
    }
    tauri_build::build()
}
