Visual Block Diagram Editor
=============================

The visual block diagram editor allows you to create complex FV-1 effects by dragging and connecting functional blocks without writing assembly code.

Editor Features
---------------

**Parameters Panel**
   Click on a block to view and modify its parameters in the right panel. Changes apply immediately with live compilation and instant feedback. The panel appears only while a block is selected; click empty canvas or press ``Escape`` to close it.

**Block Search**
   Type in the search box at the top of the palette to find a block by name.

**Resizable Panels**
   Drag the edge of the block palette or the Properties panel to make it wider or
   narrower; double-click the edge to restore the default. The widths are remembered
   across diagrams and sessions.

**Lasso Selection**
   ``Ctrl+Click`` and drag on empty canvas to select multiple blocks at once. This is useful for moving groups of blocks together.

**Multi-Select Operations**
   Hold ``Ctrl`` and click multiple blocks to add them to your selection. Delete selected blocks and connections with ``Delete``.

**Pan and Zoom**
   - **Pan**: Click and drag on empty canvas (not on a block) to move your view
   - **Zoom**: Use mouse wheel to zoom in and out

**Undo/Redo**
   - Press ``Ctrl+Z`` to undo your last action
   - Press ``Ctrl+Shift+Z`` or ``Ctrl+Y`` to redo

**Connection Validation**
   The editor prevents invalid connections and explains why the connection is invalid

Starting a Diagram
------------------

**FV-1: New block diagram program (.spndiagram) from template…** asks what to start from: an empty diagram, or one of the
published effects as a template, browsed by category. Starting from a template that already
does something close to what you want is usually faster than wiring it up from scratch — and
it is a good way to see how an effect is put together.

Creating Blocks and Connections
--------------------------------

1. **Add a Block**
   
   Drag a block from the palette on the left onto the canvas.

2. **Connect Blocks**

   a. Click an **output port** (right side of a block)
   b. Drag to an **input port** (left side) of another block
   c. Release to create the connection

   You don't need to hit the ports precisely. Each port has a generous invisible
   grab area, and while you drag a wire it snaps to the nearest compatible input
   within about 30 pixels — the wire jumps onto that port and the port is
   highlighted, so you can release anywhere nearby to complete the connection.

   Snapping only ever targets a **valid** connection: it skips outputs, type
   mismatches (audio to control), and inputs that are already connected. If a
   port refuses to snap, that connection would have been rejected anyway.

3. **Configure Parameters**
   
   Click a block to select it and modify parameters in the Properties panel.

4. **Delete Connections**
   
   Click on a connection line and press ``Delete``, or select both blocks and press ``Delete``.

Sharing Diagrams
----------------

A ``.spndiagram`` carries the source of every custom block it uses. Send it to someone, or
open it in the Easy Spin web app, and it renders, edits and compiles without the ``.atl``
files. If the machine opening it has a block with the same ``type`` id installed, the
installed block is used instead of the copy in the diagram. See :ref:`embedded-custom-blocks`.

The editor itself is shared with the Easy Spin web app, so a diagram looks and behaves the
same in both.

Block Types
-----------

**Input Blocks**
   Route audio from the hardware ADC to your signal processing chain.

**Output Blocks**
   Route processed audio to the hardware DAC.

**Control Blocks**
   Modify signals with potentiometers, smoothing, curves, and tremolo effects. 
   
   *Zero Bypass Feature (Ignore if Zero)*: Potentiometer blocks have a special setting called "Ignore if Zero". When enabled, you can provide a "Zero Bypass Value". When the physical potentiometer is turned all the way down, the control voltage automatically falls back to this specified bypass value instead of 0. This is extremely useful for parameters like Mix or Delay Time where the "zero" knob position should default to a mathematically pure state (e.g. 100% dry, or fully bypassing an effect path) rather than exactly `0.0`. The main use case is for configuring presets that you can switch to and know exactly where the controls will be set by default (so long as you turn the pots all the way down), while still having the flexibility to adjust them live if you want.

**Gain/Mixing Blocks**
   Mix multiple signals together, add gain or adjust volume levels.

**Filter Blocks**
   Apply low-pass, high-pass, or shelf filters.

**Effect Blocks**
   Apply complex effects like delays, reverbs, choruses, and flangers.

**Other Blocks**
   Utilities like tone generators and utility blocks.

Parameters and Configuration
-----------------------------

Each block type has specific parameters that you can adjust:

**Number Parameters**
   Presented as sliders or text input fields. Use the slider for quick adjustments or type for precise values.

**Selection Parameters**
   Choose from a dropdown list of predefined options (e.g., filter types).

**Boolean Parameters**
   Toggle switches for on/off options (e.g., invert).

Parameter values can often be connected to control inputs for real-time modulation. Check individual block documentation for details.

.. note::
   When a control input is connected, the parameter acts as that CV's **range
   ceiling** rather than being replaced by it. A pot at full scale reaches the
   value you set in the parameter, and a pot at zero reaches zero. Set the
   parameter first to define the range, then use the CV to sweep within it.

**Resetting a Parameter**
   Any parameter you have changed from its default shows a small ``↺`` button
   next to its name. Click it to restore the block's default value. The button
   only appears on parameters that have been modified, so it doubles as an
   at-a-glance indicator of what you've customised on a block.

Resource Indicators
-------------------

As you build your diagram, watch the status bar at the bottom of VS Code:

- **Instructions**: Shows how many of 128 instruction slots are used
- **Registers**: Shows how many of 32 registers are used
- **Delay Memory**: Shows how many of 32,768 memory words are used
- **LFOs**: Shows how many of the four available LFOs are used

If you exceed any limit, you'll see a warning in the Problems panel.

Code Optimization
------------------

The extension automatically optimizes generated code at multiple levels of aggressiveness:

**Level 0 (None)**: All blocks remain isolated with no cross-block optimizations

**Level 1 (Standard)**: 
   - Dead Code Elimination: Unused outputs don't generate code
   - Accumulator Forwarding: Redundant register operations are collapsed
   - Register Pruning: Unnecessary register moves are trimmed

**Level 2 (Aggressive)**:
   - Includes all Level 1 optimizations
   - Dead Store Elimination: Removes ``wrax`` instructions whose registers are never read
   - Section Flattening: Collapses Input/Main/Output sections into optimized topological order

**All Levels** (always applied):
   - Disconnected Output Pruning: Output ports that have no downstream connection never consume a register in the first place, conserving register space at the source
   - Register Renumbering: After all optimization passes complete, surviving register declarations are compacted sequentially from ``REG0`` upward, eliminating gaps left by pruned registers

Configure the optimization level with the ``fv1.optimizationLevel`` setting (0, 1, or 2). Higher levels produce smaller code but may be harder to debug.

.. note::
   Register limits are enforced **after** optimization, not before. This means the compiler can temporarily allocate more than 32 registers during code generation and still succeed if the optimizer eliminates enough dead stores to bring the total back under the limit.

This means your diagrams typically generate highly efficient code that uses fewer instruction slots than manual assembly.

Tips for Effective Diagrams
----------------------------

**Start Simple**
   Begin with single-effect chains and gradually add complexity.

**Monitor Resources**
   Keep an eye on the resource indicators in the status bar.

**Use Parameters**
   Take advantage of block parameters to shape your effect without additional code.

**Test in Simulator**
   Always test in the integrated simulator before programming hardware.

**Optimize Layout**
   Arrange blocks left-to-right for signal flow: inputs on the left, outputs on the right.

Example: Creating a Simple Reverb
---------------------------------

Here's a typical workflow:

1. Add an **Input** block (ADC)
2. Add one of the **Reverb** effect blocks
3. Add a **Mixer** or **Crossfade** block to blend wet and dry signals
4. Add an **Output** block (DAC)
5. Connect: Input → Reverb → Mix → Output
6. Adjust reverb parameters using the Properties panel
7. Press ``Ctrl+Shift+P`` and then select "FV-1: Open Pedal Simulator" to simulate, or "FV-1: Assemble current file and load to EEPROM" to load to a slot in your pedal

Next Steps
----------

- See :doc:`commands` for available commands and keyboard shortcuts
- See :doc:`/simulator` for information on how to use the debugger and simulator
- Check :doc:`block-developer-guide` if you want to create your own custom blocks
