use mono_core::*;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::fs;
use std::io::{self, BufRead, Write};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

struct Out {
    lock: Mutex<()>,
}

impl Out {
    fn new() -> Self {
        Self { lock: Mutex::new(()) }
    }

    fn send(&self, val: &Value) {
        let _g = self.lock.lock().unwrap();
        let mut stdout = io::stdout().lock();
        if let Ok(line) = serde_json::to_string(val) {
            let _ = writeln!(stdout, "{}", line);
            let _ = stdout.flush();
        }
    }

    fn event(&self, name: &str, data: Value) {
        self.send(&json!({ "event": name, "data": data }));
    }

    fn ok(&self, id: Value, result: Value) {
        self.send(&json!({ "id": id, "result": result }));
    }

    fn err(&self, id: Value, error: String) {
        self.send(&json!({ "id": id, "error": error }));
    }
}

struct FileSecureStorage {
    path: PathBuf,
    data: Mutex<HashMap<String, String>>,
}

impl FileSecureStorage {
    fn new(path: PathBuf) -> Self {
        let map = fs::read_to_string(&path)
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default();
        Self { path, data: Mutex::new(map) }
    }
}

impl SecureStorage for FileSecureStorage {
    fn read(&self, key: String) -> Option<String> {
        self.data.lock().unwrap().get(&key).cloned()
    }

    fn write(&self, key: String, value: Option<String>) {
        let mut map = self.data.lock().unwrap();
        match value {
            Some(v) => {
                map.insert(key, v);
            }
            None => {
                map.remove(&key);
            }
        }
        if let Ok(s) = serde_json::to_string_pretty(&*map) {
            let _ = fs::write(&self.path, s);
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                let _ = fs::set_permissions(&self.path, fs::Permissions::from_mode(0o600));
            }
        }
    }
}

struct DesktopChallenge {
    out: Arc<Out>,
}

impl ChallengeHandler for DesktopChallenge {
    fn on_challenge(&self, state: ChallengeState) {
        let s = match state {
            ChallengeState::Idle => "idle",
            ChallengeState::Running => "running",
            ChallengeState::Interactive => "interactive",
            ChallengeState::Failed => "failed",
        };
        self.out.event("challenge", json!({ "state": s }));
    }
}

struct DesktopListener {
    out: Arc<Out>,
}

impl CoreListener for DesktopListener {
    fn on_library(&self, state: LibraryState, revision: u64) {
        self.out.event("library", json!({ "state": state, "revision": revision }));
    }

    fn on_playlists(&self, state: PlaylistsState, revision: u64) {
        self.out.event("playlists", json!({ "state": state, "revision": revision }));
    }

    fn on_account(&self, state: AccountState) {
        self.out.event("account", ser_account_state(&state));
    }

    fn on_account_message(&self, message: String) {
        self.out.event("account_message", json!({ "message": message }));
    }

    fn on_sync_status(&self, status: SyncStatus) {
        self.out.event("sync_status", ser_sync_status(&status));
    }

    fn on_api_root(&self, root: String) {
        self.out.event("api_root", json!({ "root": root }));
    }

    fn on_home(&self, state: HomeState) {
        self.out.event("home", ser_home_state(&state));
    }

    fn on_auth_event(&self, event: AuthEvent) {
        let v = match event {
            AuthEvent::SignedIn { user, restored } => json!({ "type": "signed_in", "user": user, "restored": restored }),
            AuthEvent::SignedOut { expired } => json!({ "type": "signed_out", "expired": expired }),
            AuthEvent::ProfileUpdated { user, profile } => json!({ "type": "profile_updated", "user": user, "profile": profile }),
        };
        self.out.event("auth_event", v);
    }

    fn on_downloads(&self, state: DownloadsState, revision: u64) {
        self.out.event("downloads", json!({ "state": ser_downloads_state(&state), "revision": revision }));
    }

    fn on_download_progress(&self, progress: DownloadProgress) {
        self.out.event(
            "download_progress",
            json!({
                "trackId": progress.track_id,
                "bytes": progress.bytes,
                "total": progress.total,
            }),
        );
    }
}


struct DesktopConnectListener {
    out: Arc<Out>,
}

impl ConnectListener for DesktopConnectListener {
    fn on_status(&self, status: ConnectStatus) {
        self.out.event("connect_status", ser_connect_status(&status));
    }

    fn on_takeover(&self, playback: ConnectPlayback, play: bool) {
        self.out.event("connect_takeover", json!({ "playback": ser_connect_playback(&playback), "play": play }));
    }

    fn on_release(&self, by_name: Option<String>) {
        self.out.event("connect_release", json!({ "byName": by_name }));
    }

    fn on_command(&self, action: String, value: Option<f64>) {
        self.out.event("connect_command", json!({ "action": action, "value": value }));
    }
}

fn ser_connect_playback(p: &ConnectPlayback) -> Value {
    json!({
        "track": p.track,
        "queue": p.queue,
        "index": p.index,
        "position": p.position,
        "duration": p.duration,
        "playing": p.playing,
        "volume": p.volume,
        "shuffle": p.shuffle,
        "repeat": p.repeat,
    })
}

fn ser_connect_status(s: &ConnectStatus) -> Value {
    let devices: Vec<Value> = s
        .devices
        .iter()
        .map(|d| json!({
            "id": d.id,
            "name": d.name,
            "kind": d.kind,
            "active": d.active,
            "isSelf": d.is_self,
        }))
        .collect();
    json!({
        "connected": s.connected,
        "devices": devices,
        "active": s.active,
        "activeName": s.active_name,
        "remote": s.remote.as_ref().map(ser_connect_playback),
        "remoteAtMs": s.remote_at_ms,
    })
}

fn de_connect_playback(v: &Value) -> ConnectPlayback {
    let track: Option<Track> = v.get("track").cloned().and_then(|t| serde_json::from_value(t).ok());
    let queue: Vec<Track> = v.get("queue").cloned().and_then(|q| serde_json::from_value(q).ok()).unwrap_or_default();
    ConnectPlayback {
        track,
        queue,
        index: v.get("index").and_then(|x| x.as_u64()).unwrap_or(0) as u32,
        position: v.get("position").and_then(|x| x.as_f64()).unwrap_or(0.0),
        duration: v.get("duration").and_then(|x| x.as_f64()).unwrap_or(0.0),
        playing: v.get("playing").and_then(|x| x.as_bool()).unwrap_or(false),
        volume: v.get("volume").and_then(|x| x.as_f64()).unwrap_or(1.0),
        shuffle: v.get("shuffle").and_then(|x| x.as_bool()).unwrap_or(false),
        repeat: v.get("repeat").and_then(|x| x.as_i64()).unwrap_or(0) as i32,
    }
}

fn ser_account_state(s: &AccountState) -> Value {
    json!({
        "signedIn": s.signed_in,
        "user": s.user,
        "profile": s.profile,
    })
}

fn ser_sync_status(s: &SyncStatus) -> Value {
    json!({
        "syncing": s.syncing,
        "lastSynced": s.last_synced,
        "error": s.error,
    })
}

fn ser_downloads_state(s: &DownloadsState) -> Value {
    let items: Vec<Value> = s
        .items
        .iter()
        .map(|it| {
            let mut v = serde_json::to_value(it).unwrap_or(Value::Null);
            if let Some(obj) = v.as_object_mut() {
                obj.insert("path".into(), json!(it.path));
            }
            v
        })
        .collect();
    json!({
        "items": items,
        "settings": s.settings,
        "totalBytes": s.total_bytes,
        "completed": s.completed,
        "pending": s.pending,
        "failed": s.failed,
    })
}

fn ser_home_state(s: &HomeState) -> Value {
    let mut explore_map = serde_json::Map::new();
    for (k, feed) in &s.explore {
        explore_map.insert(
            k.to_string(),
            json!({
                "newAlbums": { "items": feed.new_albums.items, "loading": feed.new_albums.loading, "failed": feed.new_albums.failed },
                "tracks": { "items": feed.tracks.items, "loading": feed.tracks.loading, "failed": feed.tracks.failed },
                "albums": { "items": feed.albums.items, "loading": feed.albums.loading, "failed": feed.albums.failed },
            }),
        );
    }
    let genres: Vec<Value> = s.genres.iter().map(|g| json!({ "id": g.id, "name": g.name })).collect();
    json!({
        "songs": { "items": s.songs.items, "loading": s.songs.loading, "failed": s.songs.failed },
        "albums": { "items": s.albums.items, "loading": s.albums.loading, "failed": s.albums.failed },
        "artists": { "items": s.artists.items, "loading": s.artists.loading, "failed": s.artists.failed },
        "genres": genres,
        "explore": Value::Object(explore_map),
        "revision": s.revision,
    })
}

fn ser_search_results(r: &SearchResults) -> Value {
    let top = r.top.as_ref().map(|t| match t {
        TopResult::OfArtist { artist } => json!({ "kind": "artist", "artist": artist }),
        TopResult::OfAlbum { album } => json!({ "kind": "album", "album": album }),
        TopResult::OfTrack { track } => json!({ "kind": "track", "track": track }),
    });
    json!({
        "top": top,
        "tracks": r.tracks,
        "albums": r.albums,
        "artists": r.artists,
    })
}

fn ser_album_page(p: &AlbumPage) -> Value {
    json!({
        "album": p.album,
        "tracks": p.tracks,
        "copyright": p.copyright,
    })
}

fn ser_artist_page(p: &ArtistPage) -> Value {
    json!({
        "artist": p.artist,
        "banner": p.banner,
        "topTracks": p.top_tracks,
        "albums": p.albums,
        "singles": p.singles,
        "compilations": p.compilations,
    })
}

fn ser_stream_info(s: &StreamInfo) -> Value {
    json!({
        "url": s.url,
        "format": s.format,
        "source": s.source,
        "lossless": s.lossless,
        "bitrate": s.bitrate,
        "quality": s.quality,
        "label": s.label(),
    })
}

fn ser_lyric_word(w: &LyricWord) -> Value {
    json!({ "startMs": w.start_ms, "endMs": w.end_ms, "text": w.text })
}

fn ser_lyric_line(l: &LyricLine) -> Value {
    json!({
        "timeMs": l.time_ms,
        "text": l.text,
        "endMs": l.end_ms,
        "words": l.words.iter().map(ser_lyric_word).collect::<Vec<_>>(),
        "background": l.background.iter().map(ser_lyric_word).collect::<Vec<_>>(),
        "alignEnd": l.align_end,
        "translation": l.translation,
        "romanized": l.romanized,
    })
}

fn ser_lyrics(l: &Lyrics) -> Value {
    json!({
        "synced": l.synced.as_ref().map(|v| v.iter().map(ser_lyric_line).collect::<Vec<_>>()),
        "plain": l.plain,
        "instrumental": l.instrumental,
        "plainLines": l.plain_lines.iter().map(ser_lyric_line).collect::<Vec<_>>(),
        "source": l.source,
    })
}



fn parse_quality(s: &str) -> StreamQuality {
    match s.to_lowercase().as_str() {
        "high" => StreamQuality::High,
        "low" => StreamQuality::Low,
        _ => StreamQuality::Lossless,
    }
}

async fn handle(core: Arc<MonoCore>, method: &str, params: Value) -> Result<Value, String> {
    match method {
        "init" => {
            Ok(json!({
                "library": core.library().state(),
                "playlists": core.playlists().state(),
                "home": ser_home_state(&core.home().state()),
                "downloads": ser_downloads_state(&core.downloads().state()),
                "account": ser_account_state(&core.account().state()),
                "syncStatus": ser_sync_status(&core.sync().status()),
                "connect": ser_connect_status(&core.connect().current_status()),
                "apiRoot": core.api_root(),
                "isDefaultApiRoot": core.is_default_api_root(),
                "challengeUrl": core.session().challenge_url(),
            }))
        }

        // Home
        "home.ensure" => {
            core.home().ensure();
            Ok(ser_home_state(&core.home().state()))
        }
        "home.state" => Ok(ser_home_state(&core.home().state())),
        "home.refresh_songs" => {
            core.home().refresh_songs();
            Ok(json!({ "ok": true }))
        }
        "home.refresh_albums" => {
            core.home().refresh_albums();
            Ok(json!({ "ok": true }))
        }
        "home.refresh_artists" => {
            core.home().refresh_artists();
            Ok(json!({ "ok": true }))
        }
        "home.ensure_genres" => {
            core.home().ensure_genres();
            Ok(json!({ "ok": true }))
        }
        "home.ensure_explore" => {
            let genre = params.get("genre").and_then(|v| v.as_i64()).unwrap_or(0) as i32;
            let force = params.get("force").and_then(|v| v.as_bool()).unwrap_or(false);
            core.home().ensure_explore(genre, force);
            Ok(json!({ "ok": true }))
        }

        // Catalog
        "catalog.search" => {
            let query = params.get("query").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let res = core.catalog().search(query).await.map_err(|e| e.to_string())?;
            Ok(ser_search_results(&res))
        }
        "catalog.album" => {
            let id = params.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let res = core.catalog().album(id).await.map_err(|e| e.to_string())?;
            Ok(ser_album_page(&res))
        }
        "catalog.artist" => {
            let id = params.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let res = core.catalog().artist(id).await.map_err(|e| e.to_string())?;
            Ok(ser_artist_page(&res))
        }
        "catalog.track" => {
            let id = params.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let res = core.track(id).await.map_err(|e| e.to_string())?;
            Ok(serde_json::to_value(res).map_err(|e| e.to_string())?)
        }
        "catalog.editors_picks" => {
            let res = core.editors_picks().await.map_err(|e| e.to_string())?;
            Ok(Value::Array(res.iter().map(|p| json!({
                "kind": p.kind,
                "id": p.id,
                "title": p.title,
                "subtitle": p.subtitle,
                "artwork": p.artwork,
                "explicit": p.explicit,
                "year": p.year,
            })).collect()))
        }
        "catalog.similar_artists" => {
            let id = params.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let name = params.get("name").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let limit = params.get("limit").and_then(|v| v.as_u64()).unwrap_or(10) as u32;
            let res = core.similar_artists_for(ArtistRef { id, name }, limit).await;
            Ok(serde_json::to_value(res).map_err(|e| e.to_string())?)
        }

        // Streams
        "streams.resolve" => {
            let track_id = params.get("trackId").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let quality = params
                .get("quality")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string())
                .unwrap_or_else(|| core.library().quality().param().to_string());
            if let Some(local_path) = core.downloads().local_path(track_id.clone()) {
                return Ok(json!({
                    "url": format!("file://{}", local_path),
                    "localPath": local_path,
                    "format": "local",
                    "source": "offline",
                    "lossless": true,
                    "quality": quality,
                    "label": "Offline",
                }));
            }
            let info = core.streams().resolve(track_id, quality).await.map_err(|e| e.to_string())?;
            Ok(ser_stream_info(&info))
        }
        "streams.forget" => {
            let track_id = params.get("trackId").and_then(|v| v.as_str()).unwrap_or("").to_string();
            core.streams().forget(track_id);
            Ok(json!({ "ok": true }))
        }
        "streams.report" => {
            let track_id = params.get("trackId").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let ok = params.get("ok").and_then(|v| v.as_bool()).unwrap_or(true);
            core.streams().report(track_id, ok);
            Ok(json!({ "ok": true }))
        }
        "streams.clear_cache" => {
            core.streams().clear_cache();
            Ok(json!({ "ok": true }))
        }

        // Lyrics
        "lyrics.get" => {
            let track: Track = serde_json::from_value(params.get("track").cloned().unwrap_or(Value::Null))
                .map_err(|e| format!("Invalid track: {}", e))?;
            let l = core.lyrics().get(track).await;
            Ok(ser_lyrics(&l))
        }
        "lyrics.translate" => {
            let track: Track = serde_json::from_value(params.get("track").cloned().unwrap_or(Value::Null))
                .map_err(|e| format!("Invalid track: {}", e))?;
            let l = core.lyrics().translate(track).await;
            Ok(ser_lyrics(&l))
        }
        "lyrics.romanize" => {
            let track: Track = serde_json::from_value(params.get("track").cloned().unwrap_or(Value::Null))
                .map_err(|e| format!("Invalid track: {}", e))?;
            let l = core.lyrics().romanize(track).await;
            Ok(ser_lyrics(&l))
        }

        // Library
        "library.state" => Ok(serde_json::to_value(core.library().state()).map_err(|e| e.to_string())?),
        "library.toggle_like" => {
            let track: Track = serde_json::from_value(params.get("track").cloned().unwrap_or(Value::Null))
                .map_err(|e| e.to_string())?;
            core.library().toggle_like(track);
            Ok(serde_json::to_value(core.library().state()).map_err(|e| e.to_string())?)
        }
        "library.toggle_album" => {
            let album: Album = serde_json::from_value(params.get("album").cloned().unwrap_or(Value::Null))
                .map_err(|e| e.to_string())?;
            core.library().toggle_album(album);
            Ok(serde_json::to_value(core.library().state()).map_err(|e| e.to_string())?)
        }
        "library.toggle_artist" => {
            let artist: Artist = serde_json::from_value(params.get("artist").cloned().unwrap_or(Value::Null))
                .map_err(|e| e.to_string())?;
            core.library().toggle_artist(artist);
            Ok(serde_json::to_value(core.library().state()).map_err(|e| e.to_string())?)
        }
        "library.record_play" => {
            let track: Track = serde_json::from_value(params.get("track").cloned().unwrap_or(Value::Null))
                .map_err(|e| e.to_string())?;
            core.library().record_play(track);
            Ok(json!({ "ok": true }))
        }
        "library.record_search" => {
            let query = params.get("query").and_then(|v| v.as_str()).unwrap_or("").to_string();
            core.library().record_search(query);
            Ok(json!({ "ok": true }))
        }
        "library.remove_search" => {
            let query = params.get("query").and_then(|v| v.as_str()).unwrap_or("").to_string();
            core.library().remove_search(query);
            Ok(json!({ "ok": true }))
        }
        "library.clear_searches" => {
            core.library().clear_searches();
            Ok(json!({ "ok": true }))
        }
        "library.clear_history" => {
            core.library().clear_history();
            Ok(json!({ "ok": true }))
        }
        "library.set_quality" => {
            let q = params.get("quality").and_then(|v| v.as_str()).unwrap_or("lossless");
            core.library().set_quality(parse_quality(q));
            Ok(serde_json::to_value(core.library().state()).map_err(|e| e.to_string())?)
        }
        "library.set_autoplay" => {
            let on = params.get("on").and_then(|v| v.as_bool()).unwrap_or(true);
            core.library().set_autoplay(on);
            Ok(serde_json::to_value(core.library().state()).map_err(|e| e.to_string())?)
        }

        // Playlists
        "playlists.state" => Ok(serde_json::to_value(core.playlists().state()).map_err(|e| e.to_string())?),
        "playlists.create" => {
            let name = params.get("name").and_then(|v| v.as_str()).unwrap_or("Untitled Playlist").to_string();
            let description = params.get("description").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let tracks: Vec<Track> = params
                .get("tracks")
                .cloned()
                .and_then(|v| serde_json::from_value(v).ok())
                .unwrap_or_default();
            let pl = core.playlists().create(name, tracks, description, None, false);
            Ok(serde_json::to_value(pl).map_err(|e| e.to_string())?)
        }
        "playlists.update" => {
            let id = params.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let name = params.get("name").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let description = params.get("description").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let is_public = params.get("isPublic").and_then(|v| v.as_bool()).unwrap_or(false);
            core.playlists().update_playlist(id, name, description, None, is_public);
            Ok(serde_json::to_value(core.playlists().state()).map_err(|e| e.to_string())?)
        }
        "playlists.delete" => {
            let id = params.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string();
            core.playlists().delete(id);
            Ok(serde_json::to_value(core.playlists().state()).map_err(|e| e.to_string())?)
        }
        "playlists.add_tracks" => {
            let id = params.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let tracks: Vec<Track> = serde_json::from_value(params.get("tracks").cloned().unwrap_or(json!([])))
                .map_err(|e| e.to_string())?;
            let added = core.playlists().add_tracks(id, tracks);
            Ok(json!({ "added": added }))
        }
        "playlists.remove_at" => {
            let id = params.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let index = params.get("index").and_then(|v| v.as_i64()).unwrap_or(0) as i32;
            core.playlists().remove_at(id, index);
            Ok(serde_json::to_value(core.playlists().state()).map_err(|e| e.to_string())?)
        }

        // Radio
        "radio.batch" => {
            let seeds: Vec<Track> = serde_json::from_value(params.get("seeds").cloned().unwrap_or(json!([])))
                .map_err(|e| e.to_string())?;
            let queue_ids: Vec<String> = params
                .get("queueIds")
                .cloned()
                .and_then(|v| serde_json::from_value(v).ok())
                .unwrap_or_default();
            let limit = params.get("limit").and_then(|v| v.as_u64()).unwrap_or(15) as u32;
            let res = core.radio_batch(seeds, queue_ids, limit).await;
            Ok(serde_json::to_value(res).map_err(|e| e.to_string())?)
        }

        // Downloads
        "downloads.state" => Ok(ser_downloads_state(&core.downloads().state())),
        "downloads.download" => {
            let tracks: Vec<Track> = serde_json::from_value(params.get("tracks").cloned().unwrap_or(json!([])))
                .map_err(|e| e.to_string())?;
            core.downloads().download(tracks);
            Ok(json!({ "ok": true }))
        }
        "downloads.cancel" => {
            let ids: Vec<String> = serde_json::from_value(params.get("trackIds").cloned().unwrap_or(json!([])))
                .map_err(|e| e.to_string())?;
            core.downloads().cancel(ids);
            Ok(json!({ "ok": true }))
        }
        "downloads.remove" => {
            let ids: Vec<String> = serde_json::from_value(params.get("trackIds").cloned().unwrap_or(json!([])))
                .map_err(|e| e.to_string())?;
            core.downloads().remove(ids);
            Ok(json!({ "ok": true }))
        }
        "downloads.remove_all" => {
            core.downloads().remove_all();
            Ok(json!({ "ok": true }))
        }
        "downloads.retry_failed" => {
            core.downloads().retry_failed();
            Ok(json!({ "ok": true }))
        }
        "downloads.set_quality" => {
            let q = params.get("quality").and_then(|v| v.as_str()).map(parse_quality);
            core.downloads().set_quality(q);
            Ok(ser_downloads_state(&core.downloads().state()))
        }
        "downloads.set_download_liked" => {
            let on = params.get("on").and_then(|v| v.as_bool()).unwrap_or(false);
            core.downloads().set_download_liked(on);
            Ok(json!({ "ok": true }))
        }

        // Account & Sync
        "account.state" => Ok(ser_account_state(&core.account().state())),
        "account.sign_in" => {
            let email = params.get("email").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let password = params.get("password").and_then(|v| v.as_str()).unwrap_or("").to_string();
            core.account().sign_in(email, password).await.map_err(|e| e.to_string())?;
            Ok(ser_account_state(&core.account().state()))
        }
        "account.sign_up" => {
            let email = params.get("email").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let password = params.get("password").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let needs_confirm = core.account().sign_up(email, password).await.map_err(|e| e.to_string())?;
            Ok(json!({ "needsConfirmation": needs_confirm, "account": ser_account_state(&core.account().state()) }))
        }
        "account.sign_out" => {
            core.account().sign_out().await;
            Ok(ser_account_state(&core.account().state()))
        }
        "sync.sync_now" => {
            core.sync().sync_now();
            Ok(json!({ "ok": true }))
        }

        // Session / Challenge
        "session.on_token" => {
            let token = params.get("token").and_then(|v| v.as_str()).unwrap_or("").to_string();
            core.session().on_token(token);
            Ok(json!({ "ok": true }))
        }
        "session.on_challenge_state" => {
            let interactive = params.get("interactive").and_then(|v| v.as_bool()).unwrap_or(false);
            core.session().on_challenge_state(interactive);
            Ok(json!({ "ok": true }))
        }
        "session.on_challenge_error" => {
            core.session().on_challenge_error();
            Ok(json!({ "ok": true }))
        }
        "session.retry" => {
            core.session().retry();
            Ok(json!({ "ok": true }))
        }

        // Connect (cross-device playback handoff)
        "connect.status" => Ok(ser_connect_status(&core.connect().current_status())),
        "connect.start" => {
            let device_id = params.get("deviceId").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let name = params.get("name").and_then(|v| v.as_str()).unwrap_or("Monochrome Desktop").to_string();
            let kind = params.get("kind").and_then(|v| v.as_str()).unwrap_or("desktop").to_string();
            if !device_id.is_empty() {
                core.connect().start(device_id, name, kind);
            }
            Ok(ser_connect_status(&core.connect().current_status()))
        }
        "connect.stop" => {
            core.connect().stop();
            Ok(ser_connect_status(&core.connect().current_status()))
        }
        "connect.reconnect" => {
            core.connect().reconnect();
            Ok(json!({ "ok": true }))
        }
        "connect.report" => {
            let pb = de_connect_playback(params.get("playback").unwrap_or(&json!({})));
            let claim = params.get("claim").and_then(|v| v.as_bool()).unwrap_or(false);
            core.connect().report(pb, claim);
            Ok(json!({ "ok": true }))
        }
        "connect.command" => {
            let action = params.get("action").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let value = params.get("value").and_then(|v| v.as_f64());
            core.connect().command(action, value);
            Ok(ser_connect_status(&core.connect().current_status()))
        }
        "connect.transfer" => {
            let to = params.get("to").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let current = params.get("current").map(de_connect_playback);
            core.connect().transfer(to, current);
            Ok(json!({ "ok": true }))
        }
        "connect.rename" => {
            let name = params.get("name").and_then(|v| v.as_str()).unwrap_or("").to_string();
            core.connect().rename(name);
            Ok(json!({ "ok": true }))
        }

        // Settings
        "settings.set_api_root" => {
            let root = params.get("root").and_then(|v| v.as_str()).map(|s| s.to_string());
            core.set_api_root(root);
            Ok(json!({ "apiRoot": core.api_root(), "isDefault": core.is_default_api_root() }))
        }

        _ => Err(format!("Unknown method: {}", method)),
    }
}

#[tokio::main]
async fn main() {
    let mut args = std::env::args().skip(1);
    let mut data_dir = PathBuf::from("./mono_data");
    while let Some(arg) = args.next() {
        if arg == "--data-dir" {
            if let Some(p) = args.next() {
                data_dir = PathBuf::from(p);
            }
        }
    }
    let _ = fs::create_dir_all(&data_dir);

    let out = Arc::new(Out::new());
    let storage = Arc::new(FileSecureStorage::new(data_dir.join("secure_store.json")));
    let challenge = Arc::new(DesktopChallenge { out: out.clone() });
    let listener = Arc::new(DesktopListener { out: out.clone() });

    let config = CoreConfig {
        data_dir: data_dir.to_string_lossy().to_string(),
        user_agent: "Monochrome-Desktop/0.2.18 (Linux x86_64)".into(),
        lyrics_user_agent: Some("Monochrome-Desktop/0.2.18 (https://monochrome.st)".into()),
    };

    let core = MonoCore::new(config, storage, challenge, listener);
    core.connect().set_listener(Arc::new(DesktopConnectListener { out: out.clone() }));
    out.event("ready", json!({ "version": "0.2.18" }));

    let stdin = io::stdin();
    for line in stdin.lock().lines() {
        let Ok(line) = line else { break };
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let Ok(req) = serde_json::from_str::<Value>(trimmed) else {
            continue;
        };
        let id = req.get("id").cloned().unwrap_or(Value::Null);
        let method = req.get("method").and_then(|v| v.as_str()).unwrap_or("").to_string();
        let params = req.get("params").cloned().unwrap_or(json!({}));

        let core_c = core.clone();
        let out_c = out.clone();
        tokio::spawn(async move {
            match handle(core_c, &method, params).await {
                Ok(res) => out_c.ok(id, res),
                Err(err) => out_c.err(id, err),
            }
        });
    }
}
