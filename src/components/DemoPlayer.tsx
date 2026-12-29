"use client";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import { Logo, type LogoName } from "./Logo";

type Step = { at: number } & (
  | { kind: "user"; text: string }
  | { kind: "agent"; text: string }
  | { kind: "tool"; name: string; result: string }
  | { kind: "videos"; items: { title: string; length: string }[] }
  | { kind: "approval"; text: string; approvedAt: number }
  | { kind: "chart"; values: number[] }
);

type Demo = {
  title: string;
  summary: string;
  agent: string;
  logo: LogoName;
  duration: number;
  steps: Step[];
};

// Scripted examples. Tool names match the server; the data is made up.
const demos: Demo[] = [
  {
    title: "Merge two playlists and drop duplicates",
    summary: "Previewed first, then approved by you",
    agent: "Claude",
    logo: "claude",
    duration: 15,
    steps: [
      {
        at: 0,
        kind: "user",
        text: "Merge my two learning playlists and drop the duplicates.",
      },
      {
        at: 1.6,
        kind: "tool",
        name: "youtube_list_playlists",
        result: "“Learn” has 12 videos, “Tutorials” has 9",
      },
      {
        at: 3.4,
        kind: "tool",
        name: "youtube_get_playlist_items",
        result: "21 videos, 3 appear twice",
      },
      {
        at: 5.2,
        kind: "tool",
        name: "youtube_plan_playlist_changes",
        result: "Preview ready for review",
      },
      {
        at: 7,
        kind: "approval",
        text: "New private playlist “Learning” with 18 videos",
        approvedAt: 9.5,
      },
      {
        at: 10.5,
        kind: "tool",
        name: "youtube_start_operation",
        result: "18 of 18 added",
      },
      {
        at: 12.2,
        kind: "agent",
        text: "Done. Both original playlists are unchanged.",
      },
    ],
  },
  {
    title: "Find a talk and save it",
    summary: "One video into a private playlist",
    agent: "ChatGPT",
    logo: "openai",
    duration: 12,
    steps: [
      { at: 0, kind: "user", text: "Find recent talks about MCP servers." },
      {
        at: 1.6,
        kind: "tool",
        name: "youtube_search",
        result: "3 videos",
      },
      {
        at: 3,
        kind: "videos",
        items: [
          { title: "Designing tools agents can use", length: "18:04" },
          { title: "OAuth for MCP, step by step", length: "26:41" },
          { title: "Shipping a remote MCP server", length: "12:17" },
        ],
      },
      { at: 6, kind: "user", text: "Add the second one to “Talks”." },
      {
        at: 7.6,
        kind: "tool",
        name: "youtube_add_playlist_items",
        result: "Added",
      },
      { at: 9.2, kind: "agent", text: "Saved to your “Talks” playlist." },
    ],
  },
  {
    title: "See how your channel did this week",
    summary: "Analytics for your own channel",
    agent: "Claude",
    logo: "claude",
    duration: 10,
    steps: [
      { at: 0, kind: "user", text: "How did my channel do this week?" },
      {
        at: 1.6,
        kind: "tool",
        name: "youtube_get_creator_analytics",
        result: "7 days of views",
      },
      { at: 3.4, kind: "chart", values: [34, 41, 38, 52, 77, 94, 68] },
      {
        at: 6,
        kind: "agent",
        text: "Views peaked on Saturday, at nearly three times Monday’s.",
      },
    ],
  },
];

const clock = (seconds: number) =>
  `0:${String(Math.floor(seconds)).padStart(2, "0")}`;

export function DemoPlayer() {
  const [index, setIndex] = useState(0);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [visible, setVisible] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const feed = useRef<HTMLDivElement>(null);
  const demo = demos[index];
  const ended = time >= demo.duration;

  // With reduced motion, show the finished conversation and wait for Play.
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setPlaying(false);
      setTime(demos[0].duration);
    }
  }, []);

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => setVisible(entry.isIntersecting),
      { threshold: 0.3 },
    );
    if (stage.current) observer.observe(stage.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!playing || !visible || ended) return;
    const timer = setInterval(() => setTime((t) => t + 0.1), 100);
    return () => clearInterval(timer);
  }, [playing, visible, ended]);

  // Autoplay the next example after a short pause.
  useEffect(() => {
    if (!playing || !visible || !ended) return;
    const timer = setTimeout(() => {
      setIndex((i) => (i + 1) % demos.length);
      setTime(0);
    }, 3000);
    return () => clearTimeout(timer);
  }, [playing, visible, ended]);

  const shown = demo.steps.filter((s) => s.at <= time);
  // Follow the newest line, including when a tool result wraps a second later.
  const second = Math.floor(time);
  useEffect(() => {
    feed.current?.scrollTo({ top: feed.current.scrollHeight });
  }, [second, shown.length, index]);

  function select(next: number) {
    setIndex(next);
    setTime(0);
    setPlaying(true);
  }

  return (
    <div className="watch">
      <div className="watch-primary">
        <div className="player" ref={stage}>
          <span className="player-badge">Example, not real data</span>
          <div
            className="feed"
            ref={feed}
            tabIndex={0}
            aria-label={`Example conversation: ${demo.title}`}
          >
            <div className="feed-inner" key={index}>
              {shown.map((step, i) => (
                <Message
                  key={i}
                  step={step}
                  time={time}
                  done={time >= step.at + 1 || ended}
                />
              ))}
            </div>
          </div>
          <div className="player-controls">
            <input
              type="range"
              className="scrubber"
              min={0}
              max={demo.duration}
              step={0.1}
              value={Math.min(time, demo.duration)}
              onChange={(e) => {
                setTime(Number(e.target.value));
                setPlaying(false);
              }}
              aria-label="Position in example"
              aria-valuetext={`${clock(time)} of ${clock(demo.duration)}`}
              style={
                {
                  "--played": `${(Math.min(time, demo.duration) / demo.duration) * 100}%`,
                } as React.CSSProperties
              }
            />
            <div className="control-row">
              <button
                type="button"
                className="icon-button"
                aria-label={ended ? "Replay" : playing ? "Pause" : "Play"}
                onClick={() => {
                  if (ended) {
                    setTime(0);
                    setPlaying(true);
                  } else setPlaying(!playing);
                }}
              >
                <Icon
                  name={ended ? "replay" : playing ? "pause" : "play"}
                  size={22}
                />
              </button>
              <button
                type="button"
                className="icon-button"
                aria-label="Next example"
                onClick={() => select((index + 1) % demos.length)}
              >
                <Icon name="next" size={22} />
              </button>
              <span className="timecode">
                {clock(Math.min(time, demo.duration))} / {clock(demo.duration)}
              </span>
            </div>
          </div>
        </div>
        <h3 className="watch-title">{demo.title}</h3>
        <div className="channel-row">
          <span className="channel-avatar">
            <Logo name={demo.logo} size={20} />
          </span>
          <div>
            <strong>{demo.agent} with YouTube MCP</strong>
            <span>{demo.summary}</span>
          </div>
        </div>
      </div>
      <ul className="demo-list" aria-label="Choose an example">
        {demos.map((d, i) => (
          <li key={d.title}>
            <button
              type="button"
              aria-pressed={i === index}
              onClick={() => select(i)}
            >
              <span className="demo-marker" aria-hidden="true">
                <Icon name="play" size={14} />
              </span>
              <span className="demo-list-text">
                <strong>{d.title}</strong>
                <span>{i === index ? "Now showing" : d.summary}</span>
              </span>
              <span className="demo-length">{clock(d.duration)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Message({
  step,
  time,
  done,
}: {
  step: Step;
  time: number;
  done: boolean;
}) {
  switch (step.kind) {
    case "user":
      return <p className="msg msg-user">{step.text}</p>;
    case "agent":
      return <p className="msg msg-agent">{step.text}</p>;
    case "tool":
      return (
        <div className={`msg msg-tool ${done ? "done" : ""}`}>
          <span className="tool-state">
            {done && <Icon name="check" size={13} />}
          </span>
          <code>{step.name}</code>
          <span>{done ? step.result : "Running"}</span>
        </div>
      );
    case "videos":
      return (
        <ul className="msg msg-videos">
          {step.items.map((v, i) => (
            <li key={v.title}>
              <span className={`thumb thumb-${i + 1}`}>
                <Icon name="play" size={20} />
                <span className="duration">{v.length}</span>
              </span>
              <span>{v.title}</span>
            </li>
          ))}
        </ul>
      );
    case "approval": {
      const approved = time >= step.approvedAt;
      return (
        <div className={`msg msg-approval ${approved ? "approved" : ""}`}>
          <Icon name="shield" size={22} />
          <div>
            <strong>
              {approved ? "You approved this" : "Waiting for your approval"}
            </strong>
            <span>{step.text}</span>
          </div>
          {/* A picture of the dashboard button, not a control. */}
          <span className="fake-button" aria-hidden="true">
            {approved ? "Approved" : "Approve"}
          </span>
        </div>
      );
    }
    case "chart":
      return (
        <div
          className="msg msg-chart"
          role="img"
          aria-label="Bar chart of views from Monday to Sunday, highest on Saturday"
        >
          {step.values.map((value, i) => (
            <span key={i}>
              <i style={{ height: `${value}%` }} />
              {"MTWTFSS"[i]}
            </span>
          ))}
        </div>
      );
  }
}
