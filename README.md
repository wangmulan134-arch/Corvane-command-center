# Corvane Command Center

An English-language desktop simulation for the night-shift decision in Data Hall A. The header clock starts at 2026-11-27 02:39:55 and keeps real time. The incident follows that clock until it pauses at 02:42:30. All actions affect local simulation state.

## Run locally

Use Node.js 22.12+ or Node.js 24 and npm.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. To run the production build locally, use `npm run build` followed by `npm run preview`.

## Walk through the incident

1. The timeline follows the system clock as soon as the page opens and keeps recording through 02:52:00. Dragging the playhead back does not stop that clock. The hall topology follows the playhead: pump state, rack heat, inferred scope, and protection marks match that moment. From the full-day axis, drag the playhead or the time scale to open the recorded history and move through times that have already happened. After that, drag the time scale to look further back. Double-click the range to return to the full day. Play moves the playhead through the recorded timeline until it catches the current time. The speed control stays inactive until Play is running, and it does not change the header clock.
2. Select a pump or rack in the model or topology tree to filter its known alerts. Drag the 3D view to orbit. Scroll over the model, or use the camera controls, to zoom between 75% and 200%. The percentage resets the view.
3. At the decision point, **View evidence** opens three source alerts and the topology relationship. Alert Events stays on Overview. The All alerts tab lists every alert visible at the current time. Its table icon, and the topology tree, open the wider alerts table.
4. Select **Escalate & protect Loop 3**, review the four simulated actions, then confirm. The workspace records the decision, adds a timeline event and marks Loop 3 as protecting.
5. Choose **Notify the implementation team to handle the P3 pump fault**, review the notice, then confirm. The action log records the request. Cooling protection and workload placement stay unchanged, and **Escalate & protect Loop 3** remains available. Cancel leaves the log unchanged.
6. Select an existing timeline node to inspect it. **View at this time** moves the playhead to that moment. Alerts, curves, and actions that already occurred stay recorded, and the playhead can move forward again. Restarting or refreshing begins a fresh session.

## Data and rendering

The six starter alerts come from the exercise PDF in `01-documents/`. The fixed-seed generator in `src/mock/generateAlerts.ts` produces 340 total alerts through 02:52:00. The visible record set is selected by `visibleAlerts(simTime)`. Components derive temperature, observed impact, and the cooling hypothesis from that set.

The 40 selectable racks represent 1,200 GPUs. Solid rack heat is driven by reported temperatures. The dashed outline marks the inferred scope of Loop 3. The Three.js scene uses instanced geometry and includes an interactive isometric fallback. The default 88°C threshold and dedicated pump mapping are simulation assumptions.

Built with React, TypeScript, Vite, Tailwind CSS, shadcn-style Radix UI components, Zustand, Three.js, React Three Fiber, and Drei.
