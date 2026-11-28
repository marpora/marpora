fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        println!("cargo:rerun-if-changed=native/pdf_export.swift");
        let output =
            std::path::PathBuf::from(std::env::var("OUT_DIR").unwrap()).join("marpora-pdf-helper");
        let architecture = if std::env::var("CARGO_CFG_TARGET_ARCH").as_deref() == Ok("aarch64") {
            "arm64"
        } else {
            "x86_64"
        };
        let cache =
            std::path::PathBuf::from(std::env::var("OUT_DIR").unwrap()).join("swift-module-cache");
        let status = std::process::Command::new("xcrun")
            .args([
                "swiftc",
                "-O",
                "-target",
                &format!("{}-apple-macosx12.0", architecture),
                "-module-cache-path",
            ])
            .arg(cache)
            .arg("native/pdf_export.swift")
            .arg("-o")
            .arg(output)
            .status()
            .expect("Xcode Swift compiler is required to build macOS PDF export");
        assert!(
            status.success(),
            "Cannot compile the system WebKit PDF helper"
        );
    }
    let attributes = tauri_build::Attributes::new();
    let attributes = if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        // Link Common Controls v6 into tests as well as the shipped executable.
        // tauri-build 2.7.6 only embeds its resource manifest in application bins:
        // https://github.com/tauri-apps/tauri/issues/13419
        let manifest = std::path::PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").unwrap())
            .join("native/windows-app-manifest.xml");
        println!("cargo:rerun-if-changed={}", manifest.display());
        println!("cargo:rustc-link-arg=/MANIFEST:EMBED");
        println!("cargo:rustc-link-arg=/MANIFESTINPUT:{}", manifest.display());
        // Keep icon/version resources, avoiding a second RT_MANIFEST resource.
        attributes.windows_attributes(tauri_build::WindowsAttributes::new_without_app_manifest())
    } else {
        attributes
    };
    tauri_build::try_build(attributes).expect("Cannot configure the desktop build")
}
