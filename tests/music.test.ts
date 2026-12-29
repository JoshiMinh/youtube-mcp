import { describe, it, expect } from "vitest";
import { describeSong, matchSong, seconds, songKey } from "../src/server/music";

const video = (
  title: string,
  channelTitle: string,
  duration = "PT3M20S",
  description = "",
) => ({
  id: title,
  snippet: { title, channelTitle, description, categoryId: "10" },
  contentDetails: { duration },
});

describe("music metadata", () => {
  it("reads lengths", () => {
    expect(seconds("PT1H2M3S")).toBe(3723);
    expect(seconds("P1DT1S")).toBe(86401);
    expect(seconds(undefined)).toBe(0);
  });
  it("reads a label's credits from a Topic upload", () => {
    const song = describeSong(
      video(
        "Tune",
        "Artist - Topic",
        "PT3M20S",
        "Provided to YouTube by Label\n\nTune · Artist · Guest\n\nThe Album\n\n℗ Label\n\nReleased on: 2020-01-02\n",
      ),
    );
    expect(song).toMatchObject({
      artist: "Artist",
      title: "Tune",
      album: "The Album",
      label: "Label",
      releaseDate: "2020-01-02",
      format: "official_audio",
      variants: [],
      durationSeconds: 200,
    });
  });
  it("splits artist from title and names the version", () => {
    expect(
      describeSong(video("Artist - Tune (Official Music Video)", "ArtistVEVO")),
    ).toMatchObject({
      artist: "Artist",
      title: "Tune",
      format: "official_video",
      variants: [],
    });
    expect(
      describeSong(video("Sơn Tùng - Chúng Ta (Live at Home)", "Someone")),
    ).toMatchObject({
      artist: "Sơn Tùng",
      title: "Chúng Ta",
      variants: ["live"],
    });
    expect(describeSong(video("Live and Let Die", "Band")).variants).toEqual(
      [],
    );
  });
  it("recognises more labels and says how official an upload is", () => {
    const of = (title: string, channel: string) =>
      describeSong(video(title, channel));
    expect(of("Artist - Tune (Audio)", "Artist")).toMatchObject({
      format: "official_audio",
      confidence: 0.7,
      official: "likely",
    });
    expect(of("Artist - Tune MV", "Fan")).toMatchObject({
      title: "Tune",
      format: "official_video",
      official: "unknown",
    });
    expect(of("Artist - Tune (Performance Video)", "Fan").format).toBe(
      "performance_video",
    );
    expect(of("Tune", "Artist - Topic")).toMatchObject({
      format: "official_audio",
      official: "yes",
    });
    expect(of("Tune", "Fan")).toMatchObject({
      format: "unknown",
      confidence: 0,
      official: "unknown",
    });
  });
  it("is highly confident only about an official upload that fits", () => {
    const source = describeSong(
      video("Artist - Tune (Official Music Video)", "ArtistVEVO", "PT4M"),
    );
    const confidence = (candidate: ReturnType<typeof video>) =>
      matchSong(source, describeSong(candidate), "official_audio").confidence;
    expect(confidence(video("Tune", "Artist - Topic", "PT3M55S"))).toBe("high");
    expect(confidence(video("Tune", "Artist - Topic"))).toBe("medium");
    expect(
      confidence(video("Artist - Tune (Official Audio)", "Fan", "PT4M")),
    ).toBe("medium");
    expect(confidence(video("Artist - Tune (Live)", "ArtistVEVO"))).toBe("low");
  });
  it("gives one key to two uploads of a recording", () => {
    const a = describeSong(video("Artist - Tune (Official Video)", "Artist"));
    const b = describeSong(video("Tune", "Artist - Topic"));
    expect(songKey(a)).toBe(songKey(b));
  });
  it("ranks the same recording above a live one and another song", () => {
    const source = describeSong(video("Artist - Tune (Lyrics)", "Fan"));
    const score = (candidate: ReturnType<typeof video>) =>
      matchSong(source, describeSong(candidate), "official_audio");
    const official = score(video("Tune", "Artist - Topic"));
    const live = score(video("Artist - Tune (Live)", "Artist"));
    const other = score(video("Nothing Alike", "Nobody"));
    expect(official.sameRecording).toBe("likely");
    expect(live.sameRecording).toBe("unlikely");
    expect(official.score).toBeGreaterThan(live.score);
    expect(live.score).toBeGreaterThan(other.score);
  });
});
