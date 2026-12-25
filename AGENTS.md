---
description: Project-wide output and visual verification rules for Grasshopper Meadow.
---

# Grasshopper Meadow Rules

## Visual Change Screenshots
- Whenever you make visual, UI, styling, layout, camera, or 3D rendering changes, capture at least one fresh screenshot showing the actual updated view(s) after building.
- Copy the captured screenshot file(s) into the conversation's artifact directory and present them to the user in a user-facing Markdown artifact (e.g., `visual_changes.md` with `UserFacing: true`, `RequestFeedback: false`) using absolute artifact paths (`![Caption](/absolute/path/to/image.png)`).
- For mobile-specific fixes or portrait layout changes, include a mobile-viewport screenshot alongside or instead of the desktop screenshot.
- Stop any temporary local preview server started for screenshot capture once verification is complete.
