//! Cross-checks with the browser version's JavaScript port of this crate (ytnh-core.js). Driven by
//! tests/ytnh-core-rust.cjs, which sets YTNH_BROWSER_COMPAT to a scratch folder; without it these do nothing.
use serde_json::{json, Value};
use std::{fs, path::PathBuf};
use uuid::Uuid;
use yutanohe_library::{
    images,
    portable::{self, Limits},
    transfer, Repository,
};

fn folder() -> Option<PathBuf> {
    std::env::var_os("YTNH_BROWSER_COMPAT").map(PathBuf::from)
}

/// Phase 1: a library file written by the desktop code, with an image, an attachment-free note and a cold archive.
#[test]
fn browser_compat_1_desktop_writes() {
    let Some(dir) = folder() else { return };
    let vault = dir.join("vault");
    let image = images::store_original(&vault, include_bytes!("fixtures/images/pixel.gif"), false).unwrap();
    let mut model: Value = serde_json::from_slice(include_bytes!("fixtures/library.json")).unwrap();
    model["settings"]["pinnedItems"] = json!([model["items"][0]["id"]]);
    model["settings"]["interfaceScale"] = json!(0.86);
    model["items"][0]["content"] = json!(format!("<img src=\"assets/{}.gif\" width=\"240\" alt=\"Resized\">", image.hash));
    model["imageAssets"][&image.hash] = json!({"bytes":image.bytes,"extension":"gif","name":"test.gif"});
    let mut archive: Value = serde_json::from_slice(include_bytes!("fixtures/cold-archive.json")).unwrap();
    archive["items"][0]["content"] = json!(format!("![Archived](assets/{}.gif)", image.hash));
    fs::write(dir.join("cold-archive.json"), serde_json::to_vec(&archive).unwrap()).unwrap();
    let inventory = transfer::stage_archives(&model, &dir, &vault, &Default::default()).unwrap();
    let mut repo = Repository::create(&dir.join("desktop.sqlite"), &Uuid::new_v4().to_string(), None).unwrap();
    repo.save_with_files(&model, None, "desktop", &inventory).unwrap();
    portable::create(&repo, &vault, &dir.join("desktop.ytnh"), &dir.join("stage"), Limits::default()).unwrap();
    fs::write(dir.join("desktop.json"), serde_json::to_vec(&repo.load().unwrap()).unwrap()).unwrap();
}

/// Phase 2: the desktop opens the file the browser saved, checks it, and saves its own change on top.
#[test]
fn browser_compat_2_desktop_reads() {
    let Some(dir) = folder() else { return };
    let master = dir.join("browser.ytnh");
    if !master.exists() {
        return;
    }
    let verified = portable::verify(&master, &dir.join("verify"), Limits::default()).unwrap();
    let mut repo = Repository::open(&verified.database()).unwrap();
    repo.check().unwrap();
    let mut model = repo.load().unwrap();
    fs::write(dir.join("browser-as-read-by-desktop.json"), serde_json::to_vec(&model).unwrap()).unwrap();
    model["items"][1]["title"] = json!("Desktop edit after the browser");
    let head = repo.identity().unwrap().1;
    repo.save(&model, head.as_deref(), "desktop").unwrap();
    portable::create(&repo, &verified.objects(), &dir.join("desktop-after.ytnh"), &dir.join("stage"), Limits::default()).unwrap();
}
