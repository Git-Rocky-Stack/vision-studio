# Keyboard Shortcuts

Every keyboard shortcut Vision Studio binds, taken from the key handlers in the
source as it stands now. Where the in-app overlay (press **?**) and this page
differ, this page follows the code. For the rest of the app, see
[`USER_GUIDE.md`](./USER_GUIDE.md).

On macOS, read **Ctrl** as **Cmd** wherever a row says Ctrl/Cmd: the handlers
accept either modifier.

## How the keys are scoped

- **Typing is safe.** Single-letter shortcuts, the global undo, redo and `?`
  keys, the Story canvas keys and the Timeline keys are all ignored while focus
  is on any `input` element (text fields, but also checkboxes, radio buttons and
  range sliders), a text area, a select, or editable text. Every one of those
  handlers uses the same check, `src/utils/isEditableTarget.ts`.
- **Dialogs own the keyboard.** While any modal dialog is open (anything marked
  `aria-modal="true"`), the global undo, redo and `?` keys, the Canvas tab tool
  and mask letters, the Story canvas keys, the Timeline keys and the review
  drawer's Esc do nothing, so they cannot act on the surface behind the dialog.
  Source: `src/utils/modalGuard.ts`.
- **Panel shortcuts are live only while that panel is on screen.** The Canvas
  tab tools exist only on the Canvas tab. The generation canvas, with its zoom
  and context-menu keys, is shown on the Story tab, and on the Generate tab's
  Stage while the iteration **Overlay** view is on. The
  Timeline keys exist only while the Generate tab shows its timeline workspace
  (the **Stage** centre view, which holds the playback preview with the
  timeline under it; not in Studio mode).
- **Packaged builds lock down reload and DevTools.** See
  [Window and menu keys](#window-and-menu-keys).

## Global

| Keys | Action | Where it is active | Source file |
|------|--------|--------------------|-------------|
| `?` | Show or hide the keyboard shortcuts overlay | Anywhere, outside text fields | `src/App.tsx` |
| Ctrl/Cmd+Z | Undo the last Canvas edit (layers, strokes, adjustments, filters) | Anywhere, outside text fields. It only undoes Canvas tab edits | `src/App.tsx`, `src/store/slices/editSlice.ts` |
| Ctrl/Cmd+Y | Redo the last undone Canvas edit | Anywhere, outside text fields | `src/App.tsx` |
| Ctrl/Cmd+Shift+Z | Redo the last undone Canvas edit | Anywhere, outside text fields | `src/App.tsx` |
| Esc | Close the keyboard shortcuts overlay | While the overlay is open | `src/components/ui/KeyboardShortcuts.tsx` |

The Canvas edit history holds up to 100 steps; quick repeats of the same edit
(one slider drag) merge into a single step.

## Navigation bar

| Keys | Action | Where it is active | Source file |
|------|--------|--------------------|-------------|
| Arrow Down / Arrow Right | Open the next workspace tab (wraps to the first) | Focus on a navigation bar tab | `src/components/layout/NavBar.tsx` |
| Arrow Up / Arrow Left | Open the previous workspace tab (wraps to the last) | Focus on a navigation bar tab | `src/components/layout/NavBar.tsx` |
| Home | Open the first workspace tab | Focus on a navigation bar tab | `src/components/layout/NavBar.tsx` |
| End | Open the last workspace tab | Focus on a navigation bar tab | `src/components/layout/NavBar.tsx` |

## Dock layout

| Keys | Action | Where it is active | Source file |
|------|--------|--------------------|-------------|
| Arrow Left / Arrow Right | Resize the left or right dock by 16 px | Focus on a vertical dock resize handle (the right dock's handle is shown only in windows at least 1280 px wide; narrower windows open the review dock as a drawer) | `src/components/layout/DockviewLayout.tsx` |
| Shift+Arrow Left / Shift+Arrow Right | Resize the dock by 48 px | Focus on a vertical dock resize handle | `src/components/layout/DockviewLayout.tsx` |
| Arrow Up / Arrow Down | Move the split between stacked right-dock panels by 4 percent | Focus on a horizontal panel resize handle | `src/components/layout/DockviewLayout.tsx` |
| Shift+Arrow Up / Shift+Arrow Down | Move the split by 8 percent | Focus on a horizontal panel resize handle | `src/components/layout/DockviewLayout.tsx` |
| Double-click | Reset the handle to its default size | A dock or panel resize handle (mouse) | `src/components/layout/DockviewLayout.tsx` |
| Esc | Close the review dock drawer | While the review dock is open as a drawer (narrow windows) | `src/components/layout/DockviewLayout.tsx` |

## Canvas tab (layer editor)

| Keys | Action | Where it is active | Source file |
|------|--------|--------------------|-------------|
| V | Move tool | Canvas tab, outside text fields, region mode off | `src/features/edit/useEditToolShortcuts.ts` |
| T | Scale tool | Canvas tab, region mode off | `src/features/edit/useEditToolShortcuts.ts` |
| C | Crop tool (also opens the Crop tab) | Canvas tab, region mode off | `src/features/edit/useEditToolShortcuts.ts`, `src/components/edit/EditPropertiesPanel.tsx` |
| R | Rotate tool | Canvas tab, region mode off | `src/features/edit/useEditToolShortcuts.ts` |
| B | Brush tool | Canvas tab, region mode off | `src/features/edit/useEditToolShortcuts.ts` |
| E | Eraser tool | Canvas tab, region mode off | `src/features/edit/useEditToolShortcuts.ts` |
| S | Clone Stamp tool | Canvas tab, region mode off | `src/features/edit/useEditToolShortcuts.ts` |
| J | Heal tool | Canvas tab, region mode off | `src/features/edit/useEditToolShortcuts.ts` |
| X | Text tool (also opens the Text tab) | Canvas tab, region mode off | `src/features/edit/useEditToolShortcuts.ts` |
| U | Shape tool | Canvas tab, region mode off | `src/features/edit/useEditToolShortcuts.ts` |
| P | Pen tool | Canvas tab, region mode off | `src/features/edit/useEditToolShortcuts.ts` |
| H | Hand tool (drag to pan) | Canvas tab, region mode off | `src/features/edit/useEditToolShortcuts.ts` |
| Z | Zoom tool (click to zoom in, Shift+click to zoom out) | Canvas tab, region mode off | `src/features/edit/useEditToolShortcuts.ts`, `src/components/edit/EditCanvas.tsx` |
| I | Eyedropper tool | Canvas tab, region mode off | `src/features/edit/useEditToolShortcuts.ts` |
| Mouse wheel | Zoom the editor view | Over the Canvas tab editor, any tool | `src/components/edit/EditCanvas.tsx` |

The letter keys do nothing with Ctrl, Cmd or Alt held.

### Tool keys (Canvas tab)

| Keys | Action | Where it works | Source |
| --- | --- | --- | --- |
| [ / ] | Make the brush smaller / larger (1 px steps below 10 px, then 5, 10 and 25) | Brush, Eraser, Clone Stamp and Heal | `src/features/edit/useEditToolShortcuts.ts` |
| Alt+click | Set the Clone Stamp / Heal source | Clone Stamp or Heal, on the image | `src/components/edit/EditCanvas.tsx` |
| Shift+drag | Square rectangle, circle, or a line snapped to 45 degrees | Shape tool | `src/features/edit/shapeLayers.ts` |
| Click the first point | Close the path | Pen tool, three or more points | `src/components/edit/EditCanvas.tsx` |
| Enter / double-click | Finish an open path | Pen tool, two or more points | `src/features/edit/useEditToolShortcuts.ts`, `src/components/edit/EditCanvas.tsx` |
| Backspace / Delete | Remove the last point | Pen tool, while drawing a path | `src/features/edit/useEditToolShortcuts.ts` |
| Esc | Cancel the path | Pen tool, while drawing a path | `src/features/edit/useEditToolShortcuts.ts` |

Picking another tool also abandons an unfinished Pen path.

### Region mask tools (Canvas tab, Control or Region tab open)

Opening the Control or Region tab in the Properties panel turns region mode on,
and the same letters then drive the mask tools instead.

| Keys | Action | Where it is active | Source file |
|------|--------|--------------------|-------------|
| V | Select mask tool | Region mode on | `src/features/edit/useEditToolShortcuts.ts` |
| R | Rectangle mask tool | Region mode on | `src/features/edit/useEditToolShortcuts.ts` |
| L | Lasso (polygon) mask tool | Region mode on | `src/features/edit/useEditToolShortcuts.ts` |
| B | Mask brush | Region mode on | `src/features/edit/useEditToolShortcuts.ts` |
| E | Mask eraser | Region mode on | `src/features/edit/useEditToolShortcuts.ts` |
| I | Invert the mask | Region mode on | `src/features/edit/useEditToolShortcuts.ts` |
| Enter / Space | Select the region | Focus on a region on the canvas | `src/components/edit/RegionLockOverlay.tsx` |

### Layers panel

| Keys | Action | Where it is active | Source file |
|------|--------|--------------------|-------------|
| Arrow Up / Arrow Down | Move the layer up or down the stack | Focus on a layer's Move handle | `src/components/edit/LayerPanel.tsx` |
| Arrow Up / Arrow Down | Select the previous or next layer | Focus on a layer name | `src/components/edit/LayerPanel.tsx` |
| Home / End | Select the first or last layer | Focus on a layer name | `src/components/edit/LayerPanel.tsx` |
| F2 | Rename the layer | Focus on a layer name | `src/components/edit/LayerPanel.tsx` |
| Enter / Esc | Save or cancel the new layer name | Layer rename field (double-click a name, or press F2, to rename) | `src/components/edit/LayerPanel.tsx` |

### Control layer rail

| Keys | Action | Where it is active | Source file |
|------|--------|--------------------|-------------|
| Alt+Arrow Up / Alt+Arrow Down | Move the control layer up or down the stack | Focus on a control layer in the rail (Canvas tab editor or Story tab canvas) | `src/components/canvas/CanvasControlLayerRail.tsx` |

### Properties panel

| Keys | Action | Where it is active | Source file |
|------|--------|--------------------|-------------|
| Esc | Close the edit history popover | While the history popover is open | `src/components/edit/EditPropertiesPanel.tsx` |
| Esc | Close the color picker popover | While a color picker is open | `src/components/edit/ColorPicker.tsx` |

## Story tab canvas

The centre canvas on the Story tab is the generation canvas
(`src/components/layout/Canvas.tsx`), a different surface from the Canvas tab
editor (`CenterContent` in `src/components/layout/DockviewLayout.tsx`). The
Generate tab's Stage shows it too while the iteration **Overlay** view is on, and
the same keys work there. Its keys skip text fields and are
not triggered by Ctrl, Cmd or Alt chords.

| Keys | Action | Where it is active | Source file |
|------|--------|--------------------|-------------|
| `+` or `=` | Zoom in 10 percent (up to 200) | Story tab, outside text fields | `src/components/layout/Canvas.tsx` |
| `-` | Zoom out 10 percent (down to 25) | Story tab, outside text fields | `src/components/layout/Canvas.tsx` |
| `0` | Reset zoom and pan | Story tab, outside text fields | `src/components/layout/Canvas.tsx` |
| Mouse wheel | Zoom in or out 5 percent | Over the Story tab canvas | `src/components/layout/Canvas.tsx` |
| Shift+drag, or middle-button drag | Pan | Over the Story tab canvas | `src/components/layout/Canvas.tsx` |
| Right-click, Shift+F10, or the Menu key | Open the canvas context menu | Story tab canvas (the keys need focus on the canvas) | `src/components/layout/Canvas.tsx` |

`Canvas.tsx` also maps V, R, L, B, E and I to the mask tools while region mode
is on, but region mode is only on while the Control or Region tab of the Canvas
tab's Properties panel is open, and leaving the Canvas tab turns it off
(`src/components/edit/EditPropertiesPanel.tsx`), so those keys never reach the
Story tab canvas.

### Canvas context menu

| Keys | Action | Where it is active | Source file |
|------|--------|--------------------|-------------|
| Arrow Down / Arrow Up | Move to the next or previous item (wraps) | Context menu open | `src/components/canvas/CanvasContextMenu.tsx` |
| Home / End | First or last item | Context menu open | `src/components/canvas/CanvasContextMenu.tsx` |
| A letter | Jump to the next item starting with that letter | Context menu open | `src/components/canvas/CanvasContextMenu.tsx` |
| Esc | Close the menu | Context menu open | `src/components/canvas/CanvasContextMenu.tsx` |

## Timeline

Active while the Generate tab shows its timeline workspace: the **Stage**
centre view, outside Studio mode, where the playback preview sits above the
timeline. The handler listens on the whole window. It skips text fields, selects and
editable text; ignores Ctrl/Cmd chords other than Ctrl/Cmd+D; and, outside the
timeline itself, leaves Space, Home/End and the arrow keys to a focused button,
link, slider, tab, menu or resize handle (so Space still presses a focused
button there). Inside the timeline, Home/End and the arrows still seek, and
Space depends on how the focused control got focus: a timeline button or
switch reached with the keyboard (a clip block, a track header, Mute, Loop)
keeps Space, which presses it, while one a mouse click focused (a clip, a
track header, the time ruler) gives Space back to play or pause
(`src/utils/focusModality.ts`). With the timeline itself, or nothing, focused,
Space plays or pauses.

| Keys | Action | Where it is active | Source file |
|------|--------|--------------------|-------------|
| Space | Play or pause | Timeline shown, and no control reached with the keyboard has focus (a clicked clip, track header or ruler does not count) | `src/components/layout/Timeline.tsx` |
| Home | Jump to the start of the play range (or 0) | Timeline shown | `src/components/layout/Timeline.tsx` |
| End | Jump to the end of the play range (or the sequence) | Timeline shown | `src/components/layout/Timeline.tsx` |
| Arrow Left / Arrow Right | Seek 250 ms back or forward | Timeline shown | `src/components/layout/Timeline.tsx` |
| Shift+Arrow Left / Shift+Arrow Right | Seek 1 second back or forward | Timeline shown | `src/components/layout/Timeline.tsx` |
| Alt+Arrow Left / Alt+Arrow Right | Nudge the selected clip one frame earlier or later | Timeline shown, a clip selected on an unlocked track | `src/components/layout/Timeline.tsx` |
| S | Split the selected clip at the playhead | Timeline shown, a clip selected on an unlocked track | `src/components/layout/Timeline.tsx` |
| Ctrl/Cmd+D | Duplicate the selected clip | Timeline shown, a clip selected on an unlocked track | `src/components/layout/Timeline.tsx` |
| Delete or Backspace | Delete the selected clip (asks first) | Timeline shown, a clip selected on an unlocked track | `src/components/layout/Timeline.tsx` |
| Arrow keys | Seek 1 second back or forward (Shift: 10 seconds) | Focus on the time ruler | `src/components/layout/Timeline.tsx` |
| Page Up / Page Down | Seek a tenth of the sequence forward or back | Focus on the time ruler | `src/components/layout/Timeline.tsx` |
| Home / End | Jump to the start or end of the sequence | Focus on the time ruler | `src/components/layout/Timeline.tsx` |
| Esc | Cancel the running export; while no export is running, close the export dialog | Export MP4 dialog open | `src/components/timeline/TimelineExportDialog.tsx` |
| Enter or Space | Select a frame | Focus on a filmstrip frame (Animation mode) | `src/components/timeline/FrameFilmstrip.tsx` |
| Enter or Space | Select the track | Focus on a track header | `src/components/layout/Timeline.tsx` |

The play range buttons (Range In, Out and Clear) and the retake range controls
are buttons with no keyboard shortcut.

## Iteration timeline

| Keys | Action | Where it is active | Source file |
|------|--------|--------------------|-------------|
| Arrow Left / Arrow Up | Select the previous iteration | Focus on an iteration timeline node | `src/components/iteration/IterationTimeline.tsx` |
| Arrow Right / Arrow Down | Select the next iteration | Focus on an iteration timeline node | `src/components/iteration/IterationTimeline.tsx` |
| Home / End | Select the first or last iteration | Focus on an iteration timeline node | `src/components/iteration/IterationTimeline.tsx` |
| Enter or Space | Activate the iteration node (same as a click) | Focus on an iteration graph node | `src/components/iteration/IterationNode.tsx` |

## Workflows and Pipelines

| Keys | Action | Where it is active | Source file |
|------|--------|--------------------|-------------|
| Arrow keys | Move the node 16 px | Focus on a workflow graph node | `src/components/workflow/WorkflowGraphEditor.tsx` |
| Shift+Arrow keys | Move the node 64 px | Focus on a workflow graph node | `src/components/workflow/WorkflowGraphEditor.tsx` |
| Esc | Cancel the connection you started | A workflow connection started (Start connection), focus anywhere | `src/components/workflow/WorkflowGraphEditor.tsx` |
| Enter | Save the pipeline name | Pipeline name field | `src/components/pipeline/PipelineBuilder.tsx` |
| Esc | Cancel the rename | Pipeline name field | `src/components/pipeline/PipelineBuilder.tsx` |
| Enter or Space | Select the step | Focus on a pipeline step | `src/components/pipeline/PipelineNode.tsx` |
| Enter or Space | Expand or collapse the step settings | Focus on a step settings header | `src/components/pipeline/PipelineNodeConfig.tsx` |

## Story

| Keys | Action | Where it is active | Source file |
|------|--------|--------------------|-------------|
| Enter or Space | Select the scene | Focus on a scene card | `src/components/storyboard/SceneCard.tsx` |
| Space or Enter, then Arrow keys, then Space or Enter (Esc cancels) | Pick up, move and drop a scene (keyboard drag) | Focus on a scene's drag handle | `src/pages/StoryboardPanel.tsx` (dnd-kit keyboard sensor) |
| Enter or Space | Assign or unassign the character on the active scene | Focus on a character card | `src/components/storyboard/CharacterRefCard.tsx` |
| Esc | Close the script import dialog | Import Script open, not while generating | `src/components/storyboard/ScriptImportDialog.tsx` |
| Esc | Close the transition picker and return focus to the transition indicator | Transition picker open | `src/components/storyboard/TransitionPicker.tsx` |
| Enter | Apply the typed duration | Transition picker, Duration field | `src/components/storyboard/TransitionPicker.tsx` |

## Assets

| Keys | Action | Where it is active | Source file |
|------|--------|--------------------|-------------|
| Arrow keys | Move to the neighbouring asset | Focus on an asset card | `src/pages/AssetsPanel.tsx`, `src/hooks/useVirtualGridNavigation.ts` |
| Home / End | Move to the first or last asset | Focus on an asset card | `src/pages/AssetsPanel.tsx`, `src/hooks/useVirtualGridNavigation.ts` |
| Space | Select or deselect the asset | Focus on an asset card | `src/pages/AssetsPanel.tsx` |
| Enter | Open the asset in the Viewer (not for audio) | Focus on an asset card | `src/pages/AssetsPanel.tsx` |
| Delete | Delete the asset (asks first) | Focus on an asset card | `src/pages/AssetsPanel.tsx` |

## Foundry

| Keys | Action | Where it is active | Source file |
|------|--------|--------------------|-------------|
| Arrow Left / Arrow Right | Open the previous or next Foundry section (wraps) | Focus on a Foundry section tab | `src/pages/FoundryPage.tsx` |
| Home / End | Open the first or last Foundry section | Focus on a Foundry section tab | `src/pages/FoundryPage.tsx` |

## Generate, Batch and Templates

| Keys | Action | Where it is active | Source file |
|------|--------|--------------------|-------------|
| Esc | Close prompt history | Prompt history open | `src/components/generate/PromptHistory.tsx` |
| Esc | Close the add-style popover | Style presets add popover open | `src/components/generate/StylePresetsBar.tsx` |
| Enter or Space | Open the file picker | Focus on the Start Frame drop zone (Motion section, video) | `src/components/generate/CompactImageDropZone.tsx` |
| Enter or Space | Expand or collapse the video controls | Focus on the video controls header | `src/components/generate/VideoControls.tsx` |
| Esc | Cancel | Over-budget dialog open | `src/components/generate/OverBudgetFallbackDialog.tsx` |
| Enter or Space | Show the result in the Viewer | Focus on a result in the gallery review dock | `src/components/layout/WorkbenchGalleryDock.tsx` |
| Esc | Close the save-as-template form | Prompt Studio, Template name field | `src/components/studio/PromptTemplateLibrary.tsx` |
| Enter or Space | Open the template preview | Focus on a template card | `src/pages/TemplatesPanel.tsx` |
| Esc | Close the dialog | Template creator or template preview open | `src/components/templates/TemplateCreator.tsx`, `src/components/templates/TemplatePreviewModal.tsx` |

## Collections, projects and Settings

| Keys | Action | Where it is active | Source file |
|------|--------|--------------------|-------------|
| Enter or Space | Open the collection | Focus on a collection card | `src/components/collections/CollectionCard.tsx` |
| Enter | Save the new collection name | Collection rename field | `src/components/collections/CollectionCard.tsx` |
| Esc | Cancel the rename | Collection rename field | `src/components/collections/CollectionCard.tsx` |
| Esc | Close the menu | Add to collection menu open | `src/components/collections/AddToCollectionMenu.tsx` |
| Enter | Create the collection | Add to collection menu, new collection name field | `src/components/collections/AddToCollectionMenu.tsx` |
| Esc | Close the dialog | Smart collection dialog open | `src/components/collections/SmartCollectionDialog.tsx` |
| Enter | Add the custom tag | Smart collection dialog, custom tag field | `src/components/collections/SmartCollectionDialog.tsx` |
| Esc | Close the project menu | Project menu open (and not renaming or confirming a delete) | `src/components/layout/ProjectDropdown.tsx` |
| Enter / Esc | Save or cancel the project rename | Project rename field | `src/components/layout/ProjectDropdown.tsx` |
| Enter | Save the account name | Settings > AI & Models, Account name field | `src/pages/SettingsPanel.tsx` |
| Esc | Close the custom model list if it is open; otherwise dismiss the first-run model setup | First-run provisioning overlay, no cancel confirm open | `src/components/provisioning/FirstRunProvisioning.tsx` |

## Common controls

| Keys | Action | Where it is active | Source file |
|------|--------|--------------------|-------------|
| Arrow Right / Arrow Up | Increase by one step | Focus on a slider | `src/components/ui/Slider.tsx` |
| Arrow Left / Arrow Down | Decrease by one step | Focus on a slider | `src/components/ui/Slider.tsx` |
| Page Up / Page Down | Change by a tenth of the range | Focus on a slider | `src/components/ui/Slider.tsx` |
| Home / End | Jump to the minimum or maximum | Focus on a slider | `src/components/ui/Slider.tsx` |
| Esc | Cancel | Any confirm dialog | `src/components/ui/ConfirmDialog.tsx` |
| Tab / Shift+Tab | Cycle focus inside the dialog (focus stays trapped) | Confirm, over-budget, prompt history, first-run setup, script import, template creator and preview, smart collection and timeline export dialogs, and the shortcuts overlay | `src/hooks/useDialogFocus.ts` and the dialogs above |
| Esc | Dismiss the tooltip | A tooltip shown on focus or hover | `src/components/ui/Tooltip.tsx` |

## Window and menu keys

The window uses a hidden title bar, so on Windows and Linux the application
menu is never drawn, but its accelerators still apply. On macOS the menu shows
in the system menu bar as usual.

| Keys | Action | Where it is active | Source file |
|------|--------|--------------------|-------------|
| Ctrl+M (Windows, Linux) / Cmd+M (macOS) | Minimize the window | Packaged builds (Window menu) | `electron/services/applicationMenu.ts` |
| Cmd+H | Hide Vision Studio | macOS, packaged builds (app menu) | `electron/services/applicationMenu.ts` |
| Cmd+Alt+H | Hide the other apps | macOS, packaged builds (app menu) | `electron/services/applicationMenu.ts` |
| Cmd+Q | Quit | macOS, packaged builds (app menu) | `electron/services/applicationMenu.ts` |
| Ctrl/Cmd+Z, Ctrl+Y (Ctrl+Shift+Z on Linux, Cmd+Shift+Z on macOS), Ctrl/Cmd+X / C / V, Ctrl/Cmd+A | Undo, redo, cut, copy, paste and select all in text fields | Packaged builds (Edit menu); outside text fields Ctrl/Cmd+Z and Y are the Canvas undo and redo above | `electron/services/applicationMenu.ts` |

In packaged builds Ctrl/Cmd+W does not close the window on any platform: the
Window menu has no Close accelerator (and no Close item at all on macOS), so a
stray chord cannot end a session. Closing the window while generation jobs are
still running asks you to confirm first.

- **Packaged (installed) builds** replace Electron's default menu with one that
  keeps only the Edit roles (undo, redo, cut, copy, paste, delete, select all;
  plus paste and match style on macOS), the Window roles (minimize; on macOS
  also zoom and bring to front) and, on macOS, the app menu (about, services,
  hide, hide others, show all, quit). There is no View menu, so reload, force
  reload, DevTools, fullscreen and page zoom have no accelerator. In addition, these keys are
  swallowed before the page sees them: F5, F12, Ctrl/Cmd+R (with or without
  Shift), and Ctrl+Shift+I / J / C (Cmd+Alt+I / J / C on macOS). Source:
  `electron/services/applicationMenu.ts`, `electron/services/mainWindow.ts`.
- **Development builds** keep Electron's default menu, so Ctrl/Cmd+R reloads
  the window (and loses unsaved in-memory state), the DevTools shortcut opens
  DevTools, Ctrl/Cmd+W closes the window, and Ctrl/Cmd with `=`, `-` or `0`
  zooms the whole page. A development build loaded from the dev server also
  opens DevTools when the window is created (`electron/services/mainWindow.ts`).
