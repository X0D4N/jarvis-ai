# What this project already does

The user's rule for this project: changes are additive. Every feature below stays, and new work extends the old thing
instead of replacing it. `showcase/tauri/sidecar/test/inventory.test.mjs` fails if a tool, a subagent, a voice mode or a
speech provider goes missing from the registry, so the rule is enforced by the test suite rather than remembered.

The names it checks live in `showcase/tauri/sidecar/test/fixtures/feature-inventory.json`. Adding a tool is fine: add its
name there in the same commit.

## Talking to it
- **Voice modes** (`voicemode.mjs`): `classic` (local speech-to-text, then the text brain, then speech back) is the
  default; `live` is Gemini Live speech-to-speech, opt-in.
- **Wake name** (`wakename.mjs`): the name it answers to.
- **Speech out** (`speaker.mjs`, `voicestudio.mjs`, `fish.mjs`, `gemini.mjs`): Fish Audio and Gemini providers, plus the
  free local VoiceStudio app at `127.0.0.1:3900`.
- **Speech in** (`voice-win/`): a Rust helper using Parakeet through `parakeet-rs`, and the mic capture the sidecar
  asks for.

## Thinking
- **Brain** (`brain.mjs`, `local.mjs`, `providers.mjs`, `livebrain.mjs`, `effort.mjs`): cloud providers or a local
  model; a local model must take images and tools; requests are fitted to half the context window.
- **Second brain** (`secondbrain.mjs`), **loop guard** (`loopguard.mjs`), **safety** (`safety.mjs`), **secrets**
  (`secrets.mjs`).

## Acting on the machine
- **Hands**: `hands-win/` on Windows; `linuxdesk.mjs` reads Hyprland, Sway or X11 window lists and captures a single
  window on Linux; macOS uses the app helper.
- **Tools** (`tools.mjs`), 28 of them, plus the 4 connection tools:
  `open`, `run_command`, `read_file`, `write_file`, `list_files`, `search_files`, `take_screenshot`, `list_windows`,
  `read_window`, `act_in_app`, `see_photo`, `draw`, `web_search`, `web_fetch`, `plan_steps`, `show_list`,
  `remember_commitment`, `update_commitment`, `list_commitments`, `forget_fact`, `snooze_reminder`, `schedule_job`,
  `update_job`, `list_jobs`, `start_focus`, `stop_focus`, `use_skill`, `save_skill`, `install_skill`, `forget_skill`,
  `add_connection`, `remove_connection`, `connection_tools`, `use_connection`.
  `read_window` and `act_in_app` are offered where the platform can read the window in front.

## People and time
- **Subagents** (`subagents.mjs`): Scout, Builder, Writer, Reviewer, Tidier; reached `ask` or `auto`, up to three at
  once.
- **Briefing** (`brief.mjs`): the morning brief, day starting at 4am.
- **Jobs and reminders** (`jobs.mjs`, `beats/`), **focus** (`focus.mjs`), **snooze** (`snooze.mjs`).
- **Connections** (`mcp.mjs`): MCP servers offered as tools.

## The window
- **HUD and cards** (`notch.mjs`, `cardimage.mjs`, `draw.mjs`), **pointing** (`pointing.mjs`), **activity**
  (`activity.mjs`), **whats-new** (`whatsnew.mjs`), **intro** (`intro.mjs`), **tray** (`wintray.mjs`).
