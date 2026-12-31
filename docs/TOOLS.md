# Playlist and music tools

Every tool name starts with `youtube_`. Channel tools take `connectionId` from `youtube_get_connection_status`. Changes also take `requestId`, a UUID. Resume unfinished work by job ID or reuse the same request ID and inputs. If a completion response was lost, check YouTube before submitting another write.

## Inspect

| Tool                    | Inputs                                      | Returns                                                                                                                                        |
| ----------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `analyze_playlists`     | `playlistIds` (1–5), `match: video \| song` | Duplicates, unavailable items and, for two or more, common items, items in only one, and which videos are out of order compared with the first |
| `export_playlist`       | `playlistId`, `format: json \| csv`         | Up to 200 rows a call; follow `nextOffset`                                                                                                     |

## Change

Writes start immediately and return the result or an unfinished job ID.

| Tool                      | Inputs                                                                                                                          |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `edit_playlist`           | `playlistId` and either `operations` or `order`; `newTitle` writes the result to a new private playlist and leaves the original |
| `transfer_playlist_items` | `sourcePlaylistIds`, `targetPlaylistId` or `newTitle`, `mode`, optional `itemIds` and `skipExisting`                            |
| `plan_playlist_changes`   | `action: sort \| deduplicate \| merge \| remove_unavailable`; `sortBy` for up to three fields; `match: song`                    |
| `set_video_rating`        | `videoId`, or `videoIds` to like or unlike many                                                                                 |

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

1. `find_music_versions` with `playlistId` and `prefer: official_audio` or `official_video`. Every item is read. Items already in that format are skipped, and the rest are searched until the request deadline or Google’s quota is reached.
2. It returns `operations`, the high-confidence replacements, and `proposals`, which also lists the ones for you to decide.
3. Pass the operations you want to `edit_playlist`, with `newTitle` to keep the original. The tool starts applying the chosen replacements.
4. Use `itemIds` to continue with items that still need a search.

## Jobs

- A job sends up to 20 writes per request. `resume_job` continues it, and `skipFailed: true` passes over writes YouTube rejects, such as a removed video.
- Unfinished jobs can resume for up to 48 hours. The MCP deletes checkpoints on completion, with scheduled cleanup for expired checkpoints.
- `get_operation` lists planned steps and `get_job` returns current progress for unfinished work.
- Completion returns YouTube verification as `verified`, `unconfirmed` or `unchecked`.
- When a write response is lost, `resume_job` checks YouTube before proceeding. If it cannot confirm an insertion, it reports uncertainty and avoids another insertion.


## Limits

- Google API quotas apply. Split large changes into batches of up to 2,000 mutations per job.
- Converting in place takes two writes per song; into a new playlist, one.
- YouTube sets positions only on manually sorted playlists (`manual_sort_required`).
- No YouTube Music library, Liked Music, Watch Later or History. "Liked songs" are liked videos in the Music category.
- There is no ISRC or official-artist field, so versions and matches are estimates read from titles, channel names and credits.

## Superseded tools

`remove_playlist_items` and `get_permissions` are no longer listed, and still answer calls by name. Use `edit_playlist` with a `remove` operation, and `get_connection_status`, which now returns scopes.
