//! The attachment folder: pictures and attached files kept as ordinary files in a folder the user chose
//! (attachment-folder.js). Which folder belongs to a library is kept per computer in a small settings file.
//! Every name from the page is a relative path that must stay inside that folder.
use base64::{engine::general_purpose::STANDARD, Engine};
use serde_json::{json, Value};
use std::{
    collections::BTreeMap,
    fs,
    io::Write,
    path::{Path, PathBuf},
};
use tauri_plugin_dialog::DialogExt;
use yutanohe_library::Result;

const MAX_FILES: usize = 20_000;
const MAX_DEPTH: usize = 6;

fn arg<'a>(value: &'a Value, key: &str) -> Result<&'a str> {
    value[key].as_str().ok_or_else(|| format!("Missing {key}").into())
}

/// A path below the folder: plain names separated by `/`, nothing that leads out of it.
pub fn valid_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 1000
        && name.split('/').all(|p| {
            !p.is_empty() && p != "." && p != ".." && !p.contains(['\\', '\0']) && !(cfg!(windows) && p.contains(':'))
        })
}

/// True when this record's file is in the attachment folder; an unusable path is refused.
pub fn check_record(meta: &Value) -> Result<bool> {
    if !yutanohe_library::images::outside(meta) {
        return Ok(false);
    }
    if !valid_name(arg(meta, "file")?) {
        return Err("Invalid path in the attachment folder".into());
    }
    Ok(true)
}

struct Folder(PathBuf);
impl Folder {
    fn open(path: &Path) -> Result<Self> {
        match path.canonicalize() {
            Ok(p) if p.is_dir() => Ok(Self(p)),
            _ => Err(format!("The attachment folder “{}” is not available.", path.display()).into()),
        }
    }
    /// An existing ordinary file inside the folder, or None.
    fn find(&self, name: &str) -> Result<Option<PathBuf>> {
        if !valid_name(name) {
            return Err("Invalid file name".into());
        }
        let path = match self.0.join(name).canonicalize() {
            Ok(p) => p,
            Err(e) if matches!(e.kind(), std::io::ErrorKind::NotFound | std::io::ErrorKind::NotADirectory) => return Ok(None),
            Err(e) => return Err(e.into()),
        };
        if !path.starts_with(&self.0) {
            return Err("This file is outside the attachment folder".into());
        }
        Ok(path.is_file().then_some(path))
    }
    fn read(&self, name: &str) -> Result<Option<Vec<u8>>> {
        Ok(match self.find(name)? {
            Some(path) => Some(fs::read(path)?),
            None => None,
        })
    }
    /// A new file directly in the folder. Never replaces one, and is complete when its name appears.
    fn write(&self, name: &str, bytes: &[u8]) -> Result<()> {
        if !valid_name(name) || name.contains('/') || name.starts_with('.') {
            return Err("Invalid file name".into());
        }
        let mut file = tempfile::Builder::new().prefix(".ytnh-").tempfile_in(&self.0)?;
        file.write_all(bytes)?;
        file.as_file().sync_all()?;
        #[cfg(unix)]
        {
            // Temporary files are private; a file in the user's folder is an ordinary one.
            use std::os::unix::fs::PermissionsExt;
            file.as_file().set_permissions(fs::Permissions::from_mode(0o644))?;
        }
        file.persist_noclobber(self.0.join(name))
            .map_err(|_| format!("“{name}” could not be written to the attachment folder."))?;
        Ok(())
    }
    fn list(&self) -> Result<Vec<Value>> {
        fn walk(dir: &Path, prefix: &str, depth: usize, out: &mut Vec<Value>) -> Result<()> {
            for entry in fs::read_dir(dir)? {
                let entry = entry?;
                let Ok(name) = entry.file_name().into_string() else { continue };
                if name.starts_with('.') {
                    continue;
                }
                let kind = entry.file_type()?;
                if kind.is_dir() {
                    if depth < MAX_DEPTH {
                        walk(&entry.path(), &format!("{prefix}{name}/"), depth + 1, out)?;
                    }
                } else if kind.is_file() {
                    out.push(json!({"name": format!("{prefix}{name}"), "size": entry.metadata()?.len()}));
                }
                if out.len() > MAX_FILES {
                    return Err("This folder has too many files. Choose a folder of its own for attachments.".into());
                }
            }
            Ok(())
        }
        let mut out = Vec::new();
        walk(&self.0, "", 0, &mut out)?;
        Ok(out)
    }
}

type Settings = BTreeMap<String, PathBuf>;
fn load(file: &Path) -> Result<Settings> {
    match fs::read(file) {
        Ok(bytes) => Ok(serde_json::from_slice(&bytes)?),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Settings::new()),
        Err(e) => Err(e.into()),
    }
}
fn save(file: &Path, settings: &Settings) -> Result<()> {
    let parent = file.parent().ok_or("Missing settings folder")?;
    fs::create_dir_all(parent)?;
    let mut next = tempfile::NamedTempFile::new_in(parent)?;
    next.write_all(&serde_json::to_vec_pretty(settings)?)?;
    next.as_file().sync_all()?;
    next.persist(file).map_err(|e| e.error)?;
    Ok(())
}
fn describe(path: &Path) -> Value {
    json!({"name": path.file_name().unwrap_or(path.as_os_str()).to_string_lossy(), "path": path.to_string_lossy(), "allowed": true})
}

fn settings_file(app: &tauri::AppHandle) -> Result<PathBuf> {
    Ok(crate::portable::local_data_dir(app)?.join("attachment-folders.json"))
}

pub fn dispatch(app: &tauri::AppHandle, op: &str, args: &Value) -> Result<Value> {
    let file = settings_file(app)?;
    let key = arg(args, "key")?;
    if key.is_empty() {
        return Err("Open a library first".into());
    }
    let chosen = load(&file)?.get(key).cloned();
    if op == "folder_info" {
        return Ok(chosen.as_deref().map(describe).unwrap_or(Value::Null));
    }
    if op == "folder_choose" {
        let mut dialog = app.dialog().file().set_title("Choose the attachment folder").set_can_create_directories(true);
        if let Some(path) = chosen.filter(|p| p.is_dir()) {
            dialog = dialog.set_directory(path);
        }
        let Some(picked) = dialog.blocking_pick_folder() else { return Ok(Value::Null) };
        let path = picked.into_path().map_err(|e| e.to_string())?.canonicalize()?;
        let own = crate::portable::local_data_dir(app)?;
        if path.starts_with(own.canonicalize().unwrap_or(own)) {
            return Err("Choose a location outside YTNH's own data folder".into());
        }
        let mut settings = load(&file)?;
        settings.insert(key.into(), path.clone());
        save(&file, &settings)?;
        return Ok(describe(&path));
    }
    if op == "folder_forget" {
        let mut settings = load(&file)?;
        settings.remove(key);
        save(&file, &settings)?;
        return Ok(Value::Null);
    }
    let folder = Folder::open(&chosen.ok_or("Choose the attachment folder first.")?)?;
    match op {
        "folder_list" => Ok(Value::Array(folder.list()?)),
        "folder_read" => Ok(folder.read(arg(args, "name")?)?.map(|b| json!(STANDARD.encode(b))).unwrap_or(Value::Null)),
        "folder_write" => {
            folder.write(arg(args, "name")?, &STANDARD.decode(arg(args, "data")?)?)?;
            Ok(Value::Null)
        }
        "folder_open" => {
            use tauri_plugin_opener::OpenerExt;
            let Some(path) = folder.find(arg(args, "name")?)? else { return Ok(json!(false)) };
            if args["reveal"].as_bool() == Some(true) {
                tauri_plugin_opener::reveal_item_in_dir(&path).map_err(|e| e.to_string())?;
            } else {
                app.opener().open_path(path.to_string_lossy(), None::<&str>)?;
            }
            Ok(json!(true))
        }
        "folder_pick" => {
            let Some(picked) = app.dialog().file().set_title("Find the file").set_directory(&folder.0).blocking_pick_file() else {
                return Ok(Value::Null);
            };
            let path = picked.into_path().map_err(|e| e.to_string())?.canonicalize()?;
            if let Ok(inside) = path.strip_prefix(&folder.0) {
                let name = inside.iter().map(|p| p.to_string_lossy()).collect::<Vec<_>>().join("/");
                return Ok(json!({"inside": name}));
            }
            let name = path.file_name().ok_or("Missing file name")?.to_string_lossy().into_owned();
            Ok(json!({"name": name, "data": STANDARD.encode(fs::read(&path)?)}))
        }
        _ => Err("Unknown folder operation".into()),
    }
}

/// Export Note as Markdown…: copies the folder's files this text refers to beside the document, like the
/// library's own.
pub fn export_outside(app: &tauri::AppHandle, model: &Value, body: &str, destination: &Path) -> Result<()> {
    let wanted = outside_files(model, body)?;
    if wanted.is_empty() {
        return Ok(());
    }
    let key = model["createdAt"].as_str().unwrap_or("");
    let path = load(&settings_file(app)?)?.get(key).cloned().ok_or("Choose the attachment folder first.")?;
    copy_outside(&Folder::open(&path)?, &wanted, destination)
}
/// (path in the export, path in the attachment folder)
fn outside_files(model: &Value, body: &str) -> Result<Vec<(String, String)>> {
    let mut out = Vec::new();
    for (catalog, prefix) in [("imageAssets", "assets/"), ("fileAssets", "attachments/")] {
        for (hash, meta) in model[catalog].as_object().into_iter().flatten() {
            let target = format!("{prefix}{hash}.{}", meta["extension"].as_str().unwrap_or(""));
            if check_record(meta)? && valid_name(&target) && body.contains(&target) {
                out.push((target, arg(meta, "file")?.to_owned()));
            }
        }
    }
    Ok(out)
}
fn copy_outside(folder: &Folder, files: &[(String, String)], destination: &Path) -> Result<()> {
    for (target, name) in files {
        let from = folder.find(name)?.ok_or_else(|| format!("“{name}” isn’t in the attachment folder."))?;
        let to = destination.join(target);
        fs::create_dir_all(to.parent().ok_or("Missing export folder")?)?;
        fs::copy(from, to)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn files_are_written_once_listed_and_read_back() -> Result<()> {
        let d = tempfile::tempdir()?;
        let f = Folder::open(d.path())?;
        f.write("Teklif ü.pdf", b"one")?;
        assert!(f.write("Teklif ü.pdf", b"two").is_err(), "never replaces a file");
        assert_eq!(f.read("Teklif ü.pdf")?.as_deref(), Some(&b"one"[..]));
        assert_eq!(f.read("other.pdf")?, None);
        assert_eq!(f.read("no/such/file.pdf")?, None);
        fs::create_dir(d.path().join("2026"))?;
        fs::write(d.path().join("2026/a.txt"), b"abc")?;
        fs::write(d.path().join(".hidden"), b"x")?;
        let mut names: Vec<_> = f.list()?.iter().map(|v| (v["name"].as_str().unwrap().to_owned(), v["size"].as_u64().unwrap())).collect();
        names.sort();
        assert_eq!(names, [("2026/a.txt".to_owned(), 3), ("Teklif ü.pdf".to_owned(), 3)]);
        assert_eq!(f.read("2026/a.txt")?.as_deref(), Some(&b"abc"[..]));
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(fs::metadata(d.path().join("Teklif ü.pdf"))?.permissions().mode() & 0o777, 0o644);
        }
        Ok(())
    }
    #[test]
    fn nothing_outside_the_folder_can_be_reached() -> Result<()> {
        let d = tempfile::tempdir()?;
        let inside = d.path().join("Files");
        fs::create_dir(&inside)?;
        fs::write(d.path().join("secret.txt"), b"s")?;
        let f = Folder::open(&inside)?;
        for name in ["../secret.txt", "/etc/hosts", "", ".", "a/../../secret.txt", "a\\..\\b", "a//b"] {
            assert!(f.read(name).is_err(), "{name}");
            assert!(f.write(name, b"x").is_err(), "{name}");
        }
        assert!(f.write("sub/new.txt", b"x").is_err());
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(d.path().join("secret.txt"), inside.join("link.txt"))?;
            assert!(f.read("link.txt").is_err(), "a link out of the folder is refused");
            assert!(f.list()?.is_empty());
        }
        assert!(Folder::open(&d.path().join("gone")).is_err());
        Ok(())
    }
    #[test]
    fn the_folder_is_remembered_per_library() -> Result<()> {
        let d = tempfile::tempdir()?;
        let file = d.path().join("app/attachment-folders.json");
        assert!(load(&file)?.is_empty());
        let mut s = Settings::new();
        s.insert("2026-01-01T00:00:00.000Z".into(), d.path().into());
        save(&file, &s)?;
        assert_eq!(load(&file)?, s);
        Ok(())
    }
    #[test]
    fn a_markdown_export_brings_the_folders_files() -> Result<()> {
        let d = tempfile::tempdir()?;
        let f = Folder::open(d.path())?;
        f.write("Plan.pdf", b"pdf")?;
        let (a, b) = ("a".repeat(64), "b".repeat(64));
        let model = json!({"fileAssets": {&a: {"extension":"pdf","bytes":3,"file":"Plan.pdf"}, &b: {"extension":"pdf","bytes":3}}});
        let body = format!("[Plan](attachments/{a}.pdf) [In](attachments/{b}.pdf)");
        let files = outside_files(&model, &body)?;
        assert_eq!(files, [(format!("attachments/{a}.pdf"), "Plan.pdf".to_owned())]);
        let out = tempfile::tempdir()?;
        copy_outside(&f, &files, out.path())?;
        assert_eq!(fs::read(out.path().join(&files[0].0))?, b"pdf");
        assert!(check_record(&json!({"file":"../x"})).is_err());
        assert!(!check_record(&json!({"extension":"pdf"}))?);
        Ok(())
    }
}
