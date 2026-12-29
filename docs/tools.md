# Playlist and music tools

Every tool name starts with `youtube_`. Channel tools take `connectionId` from `youtube_get_connection_status`. Changes also take `requestId`, a UUID: retrying the same request returns the same preview.

## Inspect

| Tool                    | Inputs                                      | Returns                                                                                                                                        |
| ----------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `analyze_playlists`     | `playlistIds` (1–5), `match: video \| song` | Duplicates, unavailable items and, for two or more, common items, items in only one, and which videos are out of order compared with the first |
| `export_playlist`       | `playlistId`, `format: json \| csv`         | Up to 200 rows a call; follow `nextOffset`                                                                                                     |
| `list_playlist_backups` | `backupId` (optional)                       | Backups, or the videos in one                                                                                                                  |

## Change

All of these return a preview for dashboard approval, followed by `start_operation`.

| Tool                      | Inputs                                                                                                                          |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `edit_playlist`           | `playlistId` and either `operations` or `order`; `newTitle` writes the result to a new private playlist and leaves the original |
| `transfer_playlist_items` | `sourcePlaylistIds`, `targetPlaylistId` or `newTitle`, `mode`, optional `itemIds` and `skipExisting`                            |
| `restore_playlist`        | `backupId`, optional `playlistId` or `newTitle`                                                                                 |
| `plan_playlist_changes`   | `action: sort \| deduplicate \| merge \| remove_unavailable`; `sortBy` for up to three fields; `match: song`                    |
| `set_video_rating`        | `videoId`, or `videoIds` to like or unlike many                                                                                 |

`backup_playlist` saves a copy at once and needs no approval.

### Editing

`operations` are applied in order to the playlist as it is now. Item IDs are playlist item IDs, not video IDs.

```json
[
  { "type": "move", "itemIds": ["item3", "item4"], "toIndex": 0 },
  { "type": "replace", "itemId": "item7", "videoId": "dQw4w9WgXcQ" },
  { "type": "insert", "videoIds": ["9bZkp7q19f0"], "afterItemId": "item2" },
  { "type": "remove", "itemIds": ["item9"] }
]
```

Positions start at 0. `replace` puts the new video where the old one was, and keeps the old one if the new one cannot be added. To import a list, use `insert` with its video IDs. `order` is a list of item IDs: they take the places those items hold now, in the order listed, so a full list sets the whole order.

### Transfer modes

| Mode          | Effect on the target                                                                | Effect on the sources                       |
| ------------- | ----------------------------------------------------------------------------------- | ------------------------------------------- |
| `copy`        | Appends the videos, skipping ones already there unless `skipExisting: false`        | None                                        |
| `move`        | As `copy`                                                                           | Removes each video once it is in the target |
| `add_missing` | Appends only absent videos                                                          | None                                        |
| `mirror`      | Adds, removes and reorders until it matches the sources                             | None                                        |
| `match_order` | Puts the videos it shares with the sources in their order; adds and removes nothing | None                                        |

Unavailable videos are left out and reported.

## Music

| Tool                  | Inputs                                                                                             | Returns                                                                                                                                                                 |
| --------------------- | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `get_music_metadata`  | `playlistId` with `offset` and `limit`; or `videoIds` (up to 50); or `liked: true` and `pageToken` | Artist, song title, format, official status and version for each video; album, label and release date where YouTube credits them. A playlist scan also counts each kind |
| `find_music_versions` | `videoIds` (up to 5), or `playlistId` with optional `itemIds`; `prefer`                            | Candidates with a confidence level and reasons                                                                                                                          |

**Formats** are `official_audio`, `official_video` (a music video), `lyric_video`, `visualizer`, `performance_video` and `unknown`. **Variants** name a different recording: live, remix, cover, acoustic, instrumental, karaoke, sped up, slowed. **Official** is `yes` for auto-generated Topic and VEVO channels, `likely` for the artist's own channel, and otherwise `unknown`.

**Confidence** is `high` when an official upload in the wanted format has the same title, artist and variants and is within 10 seconds in length; `medium` when the names match but something else differs, such as a music video's longer intro; and `low` otherwise.

### Converting a playlist between audio and video

1. `find_music_versions` with `playlistId` and `prefer: official_audio` or `official_video`. Every item is read. Items already in that format are skipped, and the rest are searched until the day's allowance runs out.
2. It returns `operations`, the high-confidence replacements, and `proposals`, which also lists the ones for you to decide.
3. Pass the operations you want to `edit_playlist`, with `newTitle` to keep the original. Its preview shows what each replacement changes. Approve it and start the job.
4. Run the search again on a later day for what `counts.notSearched` reports. Results are saved for 30 days, so no song is searched twice, and converted items are skipped.

Nothing is replaced without your approval.

## Jobs

- A job sends up to 20 writes per request. `resume_job` continues it, and `skipFailed: true` passes over writes YouTube rejects, such as a removed video.
- Approval expires after 24 hours. A started job stays resumable for 30 days.
- `get_operation` pages long previews with `offset` and `limit`. `get_job` reports progress and the days of allowance left.
- A playlist that will lose or move videos is backed up when its job starts.
- When a job finishes, the service reads YouTube back and records `verified`, `unconfirmed` or `unchecked`. YouTube can lag; `get_job` with `verify: true` checks again.
- If the response to a write is lost, `resume_job` first reads YouTube. A write that happened is marked done. A move or removal that did not is sent again. An addition is sent again only if it is still missing ten minutes later. Anything else stays `uncertain` for you to review.

## Limits

- A write costs 50 quota units. With the default 1,000 units per user per day that is about 20 writes, fewer when reads use some. A change that needs more than 30 days or 2,000 writes is refused.
- Search has its own allowance, 5 calls per user per day by default. `find_music_versions` uses one per new song, so a 100-song playlist takes about 20 days to search.
- Converting in place takes two writes per song; into a new playlist, one.
- YouTube sets positions only on manually sorted playlists (`manual_sort_required`).
- A restore is a new job, not a transaction. Unavailable videos cannot return, and re-added videos get new item IDs and dates.
- No YouTube Music library, Liked Music, Watch Later or History. "Liked songs" are liked videos in the Music category.
- There is no ISRC or official-artist field, so versions and matches are estimates read from titles, channel names and credits.

## Superseded tools

`remove_playlist_items` and `get_permissions` are no longer listed, and still answer calls by name. Use `edit_playlist` with a `remove` operation, and `get_connection_status`, which now returns scopes.
