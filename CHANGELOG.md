# Change Log

## [1.9.4]

- The swept delay voice block added in 1.9.3 is now called **Swept Echo Voice**. It sounds the
  same, but a diagram saved with the 1.9.3 block needs the block replaced with the new one
- Library effects are now named **Swept Echo**, **Twin Chorus** and **Triangle Chorus**. A bank that
  refers to one of them by its earlier library name needs that slot assigned again

## [1.9.3]

- New swept delay voice block (Effects → Modulation): a swept analog-style delay for flanging,
  chorus, slap-back or a hand-tuned comb filter
- New building blocks: **Control Sum** adds two control signals, **Octave Curve** gives a knob
  equal octaves per turn, and **Soft Limiter** rounds off peaks so a feedback loop can squeal
  without clipping
- **Servo Delay** can now reach 125 ms, chase its target faster (x64), and compensate for the
  extra sample in an external feedback loop. Existing diagrams are unaffected
- Block and parameter descriptions in the diagram editor are shown on one line, with a
  **more** button for the rest

## [1.9.2]

- **Probe any signal in a block diagram.** Right-click a wire (**Probe this wire**) or an
  output port (**Probe this output**, which also works on outputs with nothing connected)
  and a live strip chart appears on the diagram while the Pedal Simulator plays it. Control
  signals show their value, audio shows its peak level. Drag a card to move it, click its
  time span to change it (0.5 to 5 s), and × to close it. Probing costs the pedal nothing:
  only the simulator's copy of the program keeps the probed signals, and the resource
  counts and the programmed pedal are unchanged.

## [1.9.1]

- New **Opto Vibe** block (Effects → Modulation): a photocell phase-shift vibe. Four
  staggered phase stages are swept by a lamp and light-dependent resistors, modelled on
  measurements of an original late-60s unit, with a Chorus to Vibrato mix and separate
  Vibrato and Lamp outputs
- AI agents can pass a diagram to `validate_diagram` and `measure_diagram` as a JSON object
  as well as a string; the tool schemas now say so

## [1.9.0]

- **Banks can carry their programs.** A `.spnbank` slot can now hold its program inside the
  bank, or name an effect from the Easy Spin effects library, instead of pointing at a file
  beside it. Such banks, including the self-contained banks the Easy Spin web app exports,
  open in the Pedal Simulator and simulate, edit, program and export to HEX like any other.
  Embedded programs are editable in place; library effects are read-only.
- **Rename programs and pots on the pedal.** In the Pedal Simulator, click a pot label or
  double-click a program name (or press F2) to rename it. A counter shows what fits on the
  Easy Spin II display. Names are saved in the `.spnbank` and written to the pedal's
  display when you program it; clear one to go back to the automatic name
- **Banks from the effects library.** The Pedal Simulator's new **Library…** button (also
  **FV-1: New Bank from Effects Library…** and Quick Actions) opens one of the ready-made
  banks the Easy Spin effects library publishes, eight effects with their names and pot
  labels, ready to audition and program to the pedal
- Downloads from the effects library (diagram templates, library banks and library slots)
  no longer hang where VS Code's proxy lookup never answers: they fall back to a direct
  connection, and report an error after 20 seconds instead of waiting forever
- New commands to move programs between a bank and files:
  - **FV-1: Embed Slot Files into Bank** copies each slot's file into the bank, optionally
    downloading library effects too, so the `.spnbank` alone works anywhere, offline included
  - **FV-1: Extract Bank Slots to Files** does the reverse, writing each embedded or library
    program to a file beside the bank so you can edit it and keep it under version control
- **Diagrams carry their custom blocks.** A `.spndiagram` now stores the source of every
  custom block it uses, so it opens, edits and compiles on another machine or in the Easy
  Spin web app without the `.atl` files. Blocks installed on your machine take precedence
  over the copies inside a diagram.
- The block diagram editor is now shared with the Easy Spin web app, and picks up:
  - a search box in the block palette
  - resizable palette and properties panels (drag the edge, double-click to reset); the
    widths are remembered
  - `Escape` clears the selection and cancels a connection in progress
- AI Patch Builder: the MCP server now uses the same tools as the Easy Spin web app's AI
  assistant, and adds **measure_diagram**, which runs a diagram in the simulator and reports
  levels, clipping, echo timing, decay and runaway feedback, so the agent can check a patch
  sounds like what you asked for and not just that it compiles
- New blocks:
  - **Invert** (Gain/Mixing) flips an audio signal's polarity, for dry + wet / dry - wet
    stereo. Control's Invert (1 - x) is unchanged
  - **Servo Delay** (Effects / Modulation) is a modulated delay tap that follows any control
    signal, so the sweep can be any shape (triangle, curved, stepped), not just the hardware
    sine. It steers a ramp LFO to the target and reads it with hardware interpolation
  - **Triangle LFO** (Control) is a software triangle LFO with a quadrature second output,
    bipolar or unipolar, that uses none of the hardware LFOs
  - **Stereo Spread** (Gain/Mixing) turns a mono effect into a stereo one: Left = dry + wet,
    Right = dry - wet, so the dry sits in the centre and the effect spreads wide. Takes two
    wet voices and has a Mix control (with CV)
- The **Chorus** block has a new **LFO Phase** option. Set one of two Chorus blocks (on LFO 0
  and LFO 1, same rate) to Inverted for a phase-locked stereo pair 180 degrees apart
- Bump fv1-core to 0.15.0 and easy-spin-ui to 0.4.0

## [1.8.8]

- Bump easy-spin-ui to 0.3.16 and fv1-core to 0.13.12
- A handful of new blocks, unique block names in generated output, Easy Spin II support

## [1.8.7]

- Bump dependencies
- Bump fv1-core to pick up a simulator fix for SKP 0,N

## [1.8.6]

- Create a new block diagram from a template, browsed by category and pulled from the
  easy-spin-effects GitHub repository
- Pots in the simulator are now labelled automatically for a `.spndiagram`, from what each
  pot is wired to — including through Smoother and other control-shaping blocks, so a pot
  feeding a delay through a smoother reads "Delay Time" rather than "CV In"
- Bump fv1-core and easy-spin-ui. Block changes worth knowing about:
  - Two new blocks: **Allpass** (four cascaded diffusers, the building block of a reverb)
    and **Chirp** (up to 30 identical all-passes for spring-style dispersion)
  - **Fixed:** 4-Voice Chorus swept twice the LFO Width you set, which ran the modulated
    taps off the end of its delay line at wider settings
  - **Fixed:** Pitch Shift ignored its Semitones setting entirely — every value produced
    the same shift, and negative values played backwards
  - **Fixed:** the Flanger's second output is now the unmodulated centre tap it was meant
    to be, instead of a fixed tap at the far end of the delay line
  - New controls: Shimmer Reverb **Diffusion** and **Wet Level**, Octave Up & Down
    **Buffer Size**, Harmonic Tremolo **Band Mode** and a **Frequency** CV input
  - Mix controls on Simple Reverb and Shimmer Reverb no longer change loudness as you
    sweep them
  - Programs use less delay RAM: memory for a block stage that is switched off is no
    longer reserved
  - A DAC block with a gain no longer costs an extra instruction

## [1.8.5]

- Bump fv1-core to pick up a simulator bugfix related to cho rda and COMPA, more efficient mixer blocks

## [1.8.4]

- Bump fv1-core to pick up a simulator bugfix related to LFOs (ramp_lfo block is also fixed)

## [1.8.3]

- Bump fv1-core to pick up fix

## [1.8.2]

- Bump dependencies
- Open .spnbank files in the simulator/bank editor

## [1.8.1]

- Pick up latest fv1-core (0.13.1)

## [1.8.0]

- Pick up latest fv1-core (0.13.0) with a bunch of new features :)
- Add an export bank to HEX feature
- Dynamic POT labels in the simulator
- Read from pedal in the simulator
- Loading a .hex now writes only the regions the file covers, so program slots the
  file leaves out are no longer erased
- Programming a bank now runs in a single connection instead of reconnecting per slot

## [1.7.2]

- Pick up latest fv1-core (0.6.16) with a fix to simple chorus and flanger blocks
- Remove redundant and broken resource usage pills from block diagram editor

## [1.7.1]

- Pick up latest fv1-core (0.6.15) with a few more minor fixes (in particular the ramp_lfo block)

## [1.7.0]

- Pick up latest fv1-core (0.6.14) with a major block audit
  - **Unified Mix behaviour**: all Mix controls now use a constant-power
    crossfade, holding level flat across the sweep instead of dipping ~3 dB
    in the middle (Bit-Mangler, Chiptune, Guitar Synth, Organ Synth, Auto Wah)
  - **Headroom fixes**: Organ Synth drawbars are now normalised (previously
    distorted at every usable input level), Spring Reverb and 2-Pole SVF no
    longer clip internally, Room Reverb output level matched to the other reverbs
  - **Blocks that were partly or wholly inert now work**: Chiptune's noise
    channel and ring modulator, the Ramp LFO, and Ducking Reverb's Sensitivity
    control
  - **CV controls now consistent**: a connected CV scales *within* the
    parameter's value rather than replacing it. Note: patches driving the
    Sin/Cos LFO Speed from a pot will run faster at the same knob position
  - Room Reverb decay roughly doubles at the same Reverb Time; Allpass controls
    capped at 0.7 and Micro-Stutter Wet Level at 1.0, above which they distorted
  - Compiler/assembler: fixed dead-store elimination deleting live state at
    optimization level 2, `@if` conditions silently dropping guarded code,
    out-of-range branches encoding silently, and duplicate labels colliding
- Debugger: live reload — edit assembly or block parameters while running
- Debugger: fixed a session leak and large performance improvements in the scope
- Fixed the spectrogram not drawing until the panel was resized
- Block diagram editor: ports snap when wiring, and each modified parameter
  has a "Reset to Default" button
- Removed `fv1.hardware.regCount` and `fv1.hardware.delaySize` settings — both
  are fixed by the FV-1 instruction encoding and were never adjustable in practice

## [1.6.7]

- Pick up latest fv1-core
  - Improve simple reverb and fix a few other block issues.

## [1.6.6]

- Pick up latest fv1-core
  - Fix SIN/COS LFO block. Add Eight Tap Delay block.
- Add MCP server for AI-assisted block diagram generation!

## [1.6.5]

- Update dependabot dependencies
- Move to new Azure deployment workflow

## [1.6.4]

- Update assembler to fix a bug in CHO RDA

## [1.6.3]

- Update simulator to fix a bug in RMPA instruction

## [1.6.2]

- Add an export to JSON for easy-spin-web and MOD plugin purposes
- Make error more obvious when no programmer is detected

## [1.6.1]

- Bump fv1-core to pick up unconnected output bugfix

## [1.6.0]

- Update simulator to mirror easy-spin.audiofab.com
  (old simulator workflow is now "debugging")
- Move creation of .spnbank files into the simulator panel

## [1.5.2]

- Move extension to use new fv1-core npm module

## [1.5.1]

- Fix LFO wrapping bug in the simulator
- Add proper delay memory read visualization

## [1.5.0]

- Add an organ synth block
- Minor bugfixes

## [1.4.9]

- Minor bugfixes
- Fix broken deployment

## [1.4.8]

- Minor block bugfixes
- The addition of numerous new blocks including:
  - Entropy LFO
  - Bit Mangler
  - Chip Tune
  - Tape Degrade
  - Ducking Reverb
  - Spectral Smear
  - Harmonic Tremolo
  - Micro Stutter
  - Sub Octave
  - Auto Wah
  - BBD Loss

## [1.4.7]

- Improve the optimizer

## [1.4.6]

- Fix color schemes to work with recent VS Code change
- Add zero POT bypass feature

## [1.4.5]

- Fix a couple of bugs in the SVF and Phaser blocks
- Improve arbitrary signal plotting

## [1.4.4]

- Added an MN3011 block
- Fixed a few bugs related to SVF and aggressive optimization

## [1.4.3]

- **New Blocks**: Envelope follower, Phaser effect, and four new Pitch shifting effects (pitch shifter, fixed offset, dual offset, octave up/down)
- **Enhanced Filters**: Added 1-pole high-pass and low-pass filters, plus 2-pole State Variable Filter (SVF)
- **New Mixers**: 2-channel and 3-channel mixers with independent level control
- **Aggressive Code Optimization**: Level 2 optimization now includes dead store elimination and section flattening for maximum code density
- **Improved Simulator**: Expanded audio stimulus library with eight test tracks for comprehensive testing scenarios and improved oscilloscope refresh rate controls
- **Parameter Control**: Blocks now support `parameter` property for enhanced control input flexibility with `@cv` macro support
- **Visual Labels**: New `labelTemplate` support for dynamic parameter display in block diagrams

## [1.4.2]

- Add ramp LFO and fix sincos LFO and tremolozer
- Allow self connections (for feedback)
- Hide spectrogram by default in simulator

## [1.4.1]

- Improved error handling
- More assembler optimizations
- User documentation!

## [1.4.0]

- Introduce a completely new assembler
- Introduce a simulator with realtime audio, oscilloscope and spectrogram
- Full source-level debugging of .spn assembly (in the simulator)
- Improved block diagram templating language (ATL - Audiofab Template Language)
- Support for larger limits on memory, number of registers and program words (simulation only)

## [1.3.3]

- Improve assembler to support JMP instruction and some other edge cases

## [1.3.2]

- Fix plate and spring reverb blocks

## [1.3.1]

- Fix an assembler bug I introduced when resolving memory addresses in EQU values
- Add more assembler tests
- Fix CoarseDelayBlock

## [1.3.0]

- Fix a relative path issue in the bank editor

## [1.2.9]

- node-hid packaging was still broken in the deployed extension - attempt #2

## [1.2.8]

- Fix broken node-hid packaging

## [1.2.7]

- Bundle the extension by following the bundling guide

## [1.2.6]

- Add an assembler test framework
- Fix assembler to support all Spin Semiconductor ROM programs
- Added clampReals option

## [1.2.5]

- A few bugfixes and integrate dependabot changes
- Auto-generate comments for potentiometer connections
- Add a plate and spring reverb block

## [1.2.4]

- Add a Minimal and Room Reverb block as well as a Constant block
- Add a couple Tone Generator blocks
- Minor UI improvements

## [1.2.3]

- Add sticky notes
- Add some more blocks (still a few untested)
- Fix a few bugs

## [1.2.2]

- Add some more blocks (untested)

## [1.2.1]

- Minor fixes

## [1.2.0]

- Block diagram programming support!
- Replaced Easy Spin Banks View with a more full-featured .spnbank editor
- Realtime compilation of the block diagram with resource usage reporting

## [1.1.1]

- Major editor UI enhancements

## [1.1.0]

- Added support for programming a .hex file to EEPROM
- Added a "Backup pedal" command to save the current pedal contents to a .hex file

## [1.0.9]

- Added support for exporting an entire bank to a .hex file

## [1.0.8]

- Added support for assigning programs to all 8 program slots and saving as a .spnbank file
- Added Easy Spin Banks view for assigning programs to banks and programming the entire bank

## [1.0.7]

- Move assembler output to the Output window
- Create problems in the Problems view and editor for assembly errors and warnings

## [1.0.6]

- Clean up syntax highlighting (resolve issue #1)

## [1.0.5]
### The Thanksgiving Release

- Minor internal assembler cleanup

## [1.0.4]

- Fixed some major delay memory allocation bugs
- Defaulted delay memory allocation to behave the same as SpinASM IDE in case I am missing something
- Fixed resolution of EQU symbols to mimic SpinASM IDE
- Added support to resolve arbitrary numeric expressions (massive Plat Reverb program now properly assembles)

## [1.0.3]

- Added a command to output to Intel HEX format

## [1.0.2]

- Added a logo to the Marketplace entry
- Added a Known Issues file
- Fix "CHO RDAL" and "RDAX" implementations due to errors in the datasheet
- Fix a rounding error when converting fixed point values

## [1.0.1]

- Fixed a bug with negative frequencies in the WLDR instruction

## [1.0.0]

- Initial release supporting syntax highlighting and assembly of FV-1 programs as well as programming the EEPROM in the [Audiofab Easy Spin(https://audiofab.com/products/easy-spin)] pedal using the [Audiofab USB Programmer](https://audiofab.com/store/easy-spin-programmer)
