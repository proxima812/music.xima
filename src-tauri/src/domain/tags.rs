//! Приведение тегов в порядок перед записью в библиотеку.
//!
//! Файлы, скачанные с сайтов-«качалок», приходят с мусорными тегами: в
//! исполнителе стоит `Download` (или адрес сайта), а имя исполнителя спрятано в
//! начале названия — `Artist - Title`. Здесь это разбирается, чтобы список,
//! группировка по артистам и поиск работали по настоящим данным.
//!
//! Правило одно: чинить только заведомо мусорное. Тег, который выглядит как
//! осмысленный, остаётся нетронутым.

use crate::domain::scan::ScannedTrack;

/// Значения тега исполнителя, которые не несут информации.
const JUNK_ARTISTS: [&str; 10] = [
    "download",
    "downloads",
    "downloaded",
    "free download",
    "unknown",
    "unknown artist",
    "various",
    "various artists",
    "неизвестен",
    "неизвестный исполнитель",
];

/// Куски, по которым узнаётся подпись сайта: в исполнителе — повод считать тег
/// мусором, в названии — повод вырезать скобочный хвост.
const SITE_MARKERS: [&str; 12] = [
    "download",
    "скачать",
    "музыка вк",
    "mp3",
    ".ru",
    ".com",
    ".net",
    ".org",
    ".club",
    ".me",
    "www.",
    "http",
];

/// Разделители между исполнителем и названием в «Artist - Title».
const TITLE_SEPARATORS: [&str; 4] = [" - ", " – ", " — ", " -- "];

/// Парные скобки, чей хвост вырезается из названия, если внутри — реклама сайта.
const BRACKETS: [(char, char); 3] = [('(', ')'), ('[', ']'), ('{', '}')];

impl ScannedTrack {
    /// Чинит теги на месте: чистит пробелы, выбрасывает мусорного исполнителя и,
    /// если исполнитель после этого неизвестен, достаёт его из названия.
    pub fn normalize_tags(&mut self) {
        self.title = collapse(&self.title);
        self.artist = clean_optional(self.artist.take());
        self.album = clean_optional(self.album.take());
        self.album_artist = clean_optional(self.album_artist.take());
        self.genre = clean_optional(self.genre.take());

        if self.artist.as_deref().is_some_and(is_junk_artist) {
            self.artist = None;
        }
        if self.album_artist.as_deref().is_some_and(is_junk_artist) {
            self.album_artist = None;
        }
        if self.album.as_deref().is_some_and(is_junk_artist) {
            self.album = None;
        }

        self.title = strip_site_noise(&self.title);

        if self.artist.is_none() {
            if let Some((artist, title)) = split_artist_title(&self.title) {
                self.artist = Some(artist);
                self.title = title;
            }
        }

        if self.title.is_empty() {
            self.title = fallback_title(&self.uri);
        }
    }
}

/// Тег без информации: пустой, служебный или подпись сайта-качалки.
pub fn is_junk_artist(raw: &str) -> bool {
    let value = raw.trim().to_lowercase();
    if value.is_empty() {
        return true;
    }

    let stripped = value.trim_matches(|c: char| !c.is_alphanumeric());
    if JUNK_ARTISTS.contains(&stripped) {
        return true;
    }

    SITE_MARKERS
        .iter()
        .any(|marker| value.contains(marker) && !marker.is_empty())
}

/// Убирает из названия рекламные скобки (`(Скачать с musify.club)`) и хвост
/// после разделителя, если он тоже подпись сайта.
pub fn strip_site_noise(raw: &str) -> String {
    let mut value = collapse(raw);

    for (open, close) in BRACKETS {
        value = strip_bracketed(&value, open, close);
    }

    for separator in TITLE_SEPARATORS {
        if let Some((head, tail)) = value.rsplit_once(separator) {
            if !head.trim().is_empty() && looks_like_site(tail) {
                value = head.trim().to_owned();
            }
        }
    }

    collapse(&value)
}

/// «Artist - Title» → (`Artist`, `Title`). `None`, если разделителя нет или одна
/// из частей пустая: обрезать название до половины хуже, чем оставить как есть.
pub fn split_artist_title(title: &str) -> Option<(String, String)> {
    for separator in TITLE_SEPARATORS {
        let Some((artist, rest)) = title.split_once(separator) else {
            continue;
        };
        let artist = collapse(artist);
        let rest = collapse(rest);
        if artist.is_empty() || rest.is_empty() || is_junk_artist(&artist) {
            continue;
        }
        return Some((artist, rest));
    }
    None
}

/// Имя файла из URI — последнее, что можно показать вместо пустого названия.
fn fallback_title(uri: &str) -> String {
    let tail = uri.rsplit(['/', '\\', ':']).next().unwrap_or(uri);
    let decoded = tail.replace("%20", " ").replace('_', " ");
    let name = decoded
        .rsplit_once('.')
        .map_or(decoded.as_str(), |(stem, _)| stem);
    let collapsed = collapse(name);
    if collapsed.is_empty() {
        "Без названия".to_owned()
    } else {
        collapsed
    }
}

fn clean_optional(value: Option<String>) -> Option<String> {
    let cleaned = collapse(value.as_deref().unwrap_or_default());
    if cleaned.is_empty() {
        None
    } else {
        Some(cleaned)
    }
}

/// Схлопывает любые пробельные последовательности в один пробел и обрезает края.
fn collapse(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    for word in raw.split_whitespace() {
        if !out.is_empty() {
            out.push(' ');
        }
        out.push_str(word);
    }
    out
}

fn looks_like_site(raw: &str) -> bool {
    let value = raw.trim().to_lowercase();
    !value.is_empty() && SITE_MARKERS.iter().any(|marker| value.contains(marker))
}

/// Вырезает скобочные группы, внутри которых подпись сайта. Вложенность не
/// разбирается: у таких тегов её не бывает.
fn strip_bracketed(value: &str, open: char, close: char) -> String {
    let mut out = String::with_capacity(value.len());
    let mut rest = value;

    while let Some(start) = rest.find(open) {
        let Some(offset) = rest[start..].find(close) else {
            break;
        };
        let end = start + offset + close.len_utf8();
        let inner = &rest[start + open.len_utf8()..end - close.len_utf8()];

        out.push_str(&rest[..start]);
        if !looks_like_site(inner) {
            out.push_str(&rest[start..end]);
        }
        rest = &rest[end..];
    }

    out.push_str(rest);
    out
}

#[cfg(test)]
mod tests {
    use super::{is_junk_artist, split_artist_title, strip_site_noise};
    use crate::domain::scan::ScannedTrack;

    fn track(title: &str, artist: Option<&str>) -> ScannedTrack {
        ScannedTrack {
            uri: "content://tree/x/Some_File.mp3".to_owned(),
            title: title.to_owned(),
            artist: artist.map(str::to_owned),
            album: None,
            album_artist: None,
            duration_ms: 1000,
            track_number: None,
            disc_number: None,
            year: None,
            genre: None,
            bitrate: None,
            sample_rate: None,
            size: 1,
            mime_type: None,
            folder: None,
            date_added: 0,
            last_modified: 0,
            cover_key: None,
        }
    }

    #[test]
    fn detects_download_tags() {
        assert!(is_junk_artist("Download"));
        assert!(is_junk_artist(" download "));
        assert!(is_junk_artist("Скачать музыку"));
        assert!(is_junk_artist("musify.club"));
        assert!(is_junk_artist(""));
        assert!(!is_junk_artist("Radiohead"));
        assert!(!is_junk_artist("Depeche Mode"));
    }

    #[test]
    fn pulls_artist_out_of_title_when_tag_is_download() {
        let mut value = track("Radiohead - Creep", Some("Download"));
        value.normalize_tags();
        assert_eq!(value.artist.as_deref(), Some("Radiohead"));
        assert_eq!(value.title, "Creep");
    }

    #[test]
    fn keeps_real_artist_tag_and_full_title() {
        let mut value = track("Radiohead - Creep", Some("Radiohead"));
        value.normalize_tags();
        assert_eq!(value.artist.as_deref(), Some("Radiohead"));
        assert_eq!(value.title, "Radiohead - Creep");
    }

    #[test]
    fn strips_site_advertising_from_title() {
        assert_eq!(strip_site_noise("Creep (Скачать с musify.club)"), "Creep");
        assert_eq!(strip_site_noise("Creep [mp3crazy.ru]"), "Creep");
        assert_eq!(strip_site_noise("Creep - musify.club"), "Creep");
        assert_eq!(strip_site_noise("Creep (Live)"), "Creep (Live)");
    }

    #[test]
    fn collapses_whitespace_and_drops_empty_tags() {
        let mut value = track("  Creep   Live ", Some("   "));
        value.album = Some("  ".to_owned());
        value.normalize_tags();
        assert_eq!(value.title, "Creep Live");
        assert_eq!(value.artist, None);
        assert_eq!(value.album, None);
    }

    #[test]
    fn falls_back_to_file_name_for_empty_title() {
        let mut value = track("   ", Some("Download"));
        value.normalize_tags();
        assert_eq!(value.title, "Some File");
    }

    #[test]
    fn splits_on_dash_variants() {
        assert_eq!(
            split_artist_title("Nirvana – Lithium"),
            Some(("Nirvana".to_owned(), "Lithium".to_owned()))
        );
        assert_eq!(split_artist_title("Lithium"), None);
        assert_eq!(split_artist_title(" - Lithium"), None);
    }
}
