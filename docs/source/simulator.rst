Simulator & Debugger
====================

The extension provides two distinct ways to test your DSP logic without needing hardware connected: the highly interactive **Pedal Simulator**, and the low-level **Debugger**.

Pedal Simulator
---------------

The Pedal Simulator provides a user-friendly, interactive 3D pedal interface based on the `easy-spin-ui` framework. This allows you to test your effects with the exact look and feel of the physical Easy Spin hardware.

.. image:: _static/images/pedal_simulator.png
   :alt: Pedal Simulator
   :align: center

Key Features
^^^^^^^^^^^^

Real-time Audio Monitor
"""""""""""""""""""""""

Hear your effect in real-time. Use the **Audio Monitor** panel to select your input source. You can choose from built-in test audio files optimized for different testing scenarios, or supply your own WAV files.

Interactive Controls
""""""""""""""""""""

The simulator provides real-time, drag-and-drop control of **POT0**, **POT1**, and **POT2** right on the virtual pedal. You can also click the footswitch to toggle the **Bypass** state, ensuring your effect behaves correctly across its full parameter range.

Program Bank Management
"""""""""""""""""""""""

The Pedal Simulator also serves as your visual bank editor. You can drag and drop ``.spn`` or ``.spndiagram`` files into any of the 8 slots to build out a program bank (``.spnbank`` file), then program them all to the pedal in one go.

Naming Programs and Pots
""""""""""""""""""""""""

Program names and pot labels can be edited right on the pedal:

- **Pot labels:** click the label above a knob, type, and press ``Enter`` (``Escape``
  cancels). The labels belong to the bank slot that is playing, so this works when the
  program is in a slot.
- **Program names:** double-click a name in the slot list, click the pencil that appears
  on hover, or press ``F2`` on a selected slot.

While you type, a counter shows how much the Easy Spin II display can show: 12 characters
for a pot label, 16 for a program name. Characters the pedal's font lacks are flagged, as
they show as spaces on the pedal. A dot (•) marks a name of your own; clear the box, or
click ↺ next to a pot label, to go back to the automatic name (the file's, the effect's,
or what the diagram wires that pot to).

Names are stored in the ``.spnbank`` (each slot's ``name`` and ``controls``), so like any
other bank change they are kept when you save the bank. They are also what gets written to
the pedal's display the next time you program it.

.. _bank-slot-sources:

Where a Slot's Program Lives
""""""""""""""""""""""""""""

A slot gets its program in one of three ways:

- **A file** beside the bank, the usual case when you drop a file onto a slot.
- **Embedded** in the bank itself: a block diagram, ``.spn`` assembly or Intel HEX. A
  self-contained bank exported from the Easy Spin web app is made of these, so it needs
  no other files.
- **A library effect**, named by its id in the Easy Spin effects library and downloaded
  when needed. The web app writes these when you add a library effect to a bank without
  exporting it self-contained.

All three behave the same in the simulator: you can audition, open, program and export
any slot. Opening an embedded slot gives you an editor tab for the program inside the
bank; saving that tab writes the change back into the bank. Library effects are
read-only. To change one, extract it to a file first.

Two commands move programs between the bank and files (see :doc:`commands`):

- **FV-1: Embed Slot Files into Bank** copies file slots into the bank, and optionally
  downloads library effects too. The result is a single ``.spnbank`` that works on any
  machine and in the web app, offline included. Block diagrams take their custom blocks
  with them.
- **FV-1: Extract Bank Slots to Files** writes embedded and library programs out as files
  beside the bank, for editing and version control.

.. note::
   A bank that uses library effects needs an internet connection to load them. Embed them
   first if you want to use the bank offline.

.. _library-banks:

Banks from the Effects Library
""""""""""""""""""""""""""""""

The Easy Spin effects library also publishes ready-made banks of eight effects, such as
Delays, Reverbs, and Pitch and Chorus. To open one, click **Library…** in the simulator
toolbar, or run **FV-1: New Bank from Effects Library…** (also under Quick Actions). Then
pick a bank.

It opens as a new, unsaved bank with the bank's own program names and pot labels, so you
can audition every slot and program all eight to the pedal at once. Its slots are library
effects, so they are read-only and need an internet connection. Click **Save** to keep it
as a ``.spnbank``, and run **FV-1: Embed Slot Files into Bank** (with library effects) if
you want it to work offline.

How to Use the Simulator
^^^^^^^^^^^^^^^^^^^^^^^^

1. Open the Command Palette (``Ctrl+Shift+P``) and select **"FV-1: Open Pedal Simulator"**.
2. Select an audio source and click the pedal footswitch to enable the effect.

Low-Level Debugging
-------------------

For advanced troubleshooting, the old simulator interface is preserved as the **Debugger**. It integrates with the VS Code debug infrastructure and provides deep access to internal variables and signals.

.. image:: _static/images/debug1.png
   :alt: Debugger
   :align: center

Key Features
^^^^^^^^^^^^

Multi-trace Oscilloscope & Visualizations
"""""""""""""""""""""""""""""""""""""""""

Visualize any register or symbol with logarithmic zoom (ranging from 1ms to 1s). The oscilloscope allows you to inspect the accumulator, hardware POTs, and internal registers simultaneously.

.. image:: _static/images/visualizations.png
   :alt: Simulator Visualizations
   :align: center

Additionally, the **Spectrogram** view provides a frequency-domain representation of your signal.

.. image:: _static/images/spectrogram.png
   :alt: Simulator Spectrogram
   :align: center

Memory Visualization
""""""""""""""""""""

The **Delay Memory** view provides a live map of the 32k-word delay RAM.

.. image:: _static/images/delay_memory.png
   :alt: Delay Memory Visualization
   :align: center

It shows the current read/write pointers and how your program is utilizing delay memory in real-time.

Step-through Debugging
""""""""""""""""""""""

Set breakpoints in your assembly code or visual diagram and step through your program instruction-by-instruction. While paused, you can inspect the exact state of all 32 registers, the accumulator, and the LFOs.

Interactive Controls
^^^^^^^^^^^^^^^^^^^^

The debugger provides real-time control of **POT0**, **POT1**, and **POT2** via sliders in the UI. You can also toggle the **Bypass** state to compare your processed signal with the dry input, ensuring your effect behaves correctly across its full parameter range.

Live Reload
^^^^^^^^^^^

You do not need to stop and restart the debugger to try a change. While a session
is running, editing the program under debug recompiles it and swaps it into the
running simulator:

- **Assembly (**\ ``.spn``\ **)** — edits are picked up as you type, about 200 ms
  after you stop. You do not have to save the file first.
- **Block diagrams (**\ ``.spndiagram``\ **)** — changing a block parameter
  recompiles the graph and reloads it, so you can hear a parameter sweep while
  the effect is running.

Breakpoints are re-resolved against the new code, so a breakpoint follows its
line as instructions shift above it. If the edit does not compile, the message is
written to the Debug Console and the **previously loaded program keeps running** —
a half-typed line will not drop your session or interrupt the audio.

.. note::
   Reloading resets the simulator state, so delay lines and reverb tails restart
   from silence at each reload. Set ``fv1.simulation.liveReload`` to ``false`` to
   turn this off and return to reloading only on an explicit restart.

How to Use the Debugger
^^^^^^^^^^^^^^^^^^^^^^^

1. Open a block diagram (``.spndiagram``) or assembly file (``.spn``).
2. Press ``Ctrl+Shift+P`` and select **"FV-1: Launch Debugger"** (or press ``F5``).
3. The VS Code debug view will open and the program will be stopped on the first instruction.

Click the panel to enable audio monitoring and visualizations...

.. image:: _static/images/click_to_enable.png
   :alt: Enable Audio Monitoring
   :align: center

...then click the "Continue (F5)" button to begin debugging.

.. image:: _static/images/debug_continue.png
   :alt: Continue Debugging
   :align: center

.. tip::
   Always test your designs using both the Pedal Simulator and the Debugger before programming to hardware to ensure logic correctness and avoid unexpected behavior.
