---
title: Equalizing audio
description: An overview of the Equalizer panel — parametric filters, AutoEQ,
  audio preview, and hardware EQ.
editUrl: true
head: []
template: doc
sidebar:
  order: 10
  hidden: false
  attrs: {}
pagefind: true
draft: false
---

The **Equalizer panel** lets you design a parametric EQ, preview it with real audio, and optionally send it to a compatible hardware device. This page is the user-guide-level introduction. The full feature reference lives at [Equalizer](../features/equalizer.mdx), and hardware bridging is documented at [Device PEQ](../features/device-peq.mdx).

{/* TODO: screenshot of Equalizer panel with a couple of filters added and the audio player visible */}

## What EQ is for, in one paragraph

A headphone measurement shows you exactly where a device is louder or quieter than you'd like. **EQ lets you digitally counteract those differences** before the audio reaches the headphone — turning down a peak at 5 kHz, boosting the sub-bass a little, softening sibilance on vocals. It's the same principle as the bass/treble knobs on an old stereo, just more precise and more surgical.

modernGraphTool's EQ panel works on measurements, not on arbitrary audio files. You pick a loaded device, add filters, and see both the modified measurement curve on the graph and — if you enable playback — hear the filters applied to a test audio sample in your browser.

## The panel at a glance

Opening the Equalizer panel (third menu icon, or press **3** on desktop) shows you:

- A **master enable switch** at the top — flip it off to temporarily disable the whole EQ without losing your filters.
- A **device selector** next to the switch — tells the EQ which loaded curve to modify.
- Four tabs underneath: **Filters**, **AutoEQ**, **History** and **Device**, with a gear for **Settings** at the end. On a panel 720 px wide or more, the filter list stays on the left and the tabs beside it are AutoEQ, History and Device. See [Tabs](../features/equalizer.mdx#tabs).
- The **filter list** — the actual EQ bands, under a **channel switch** (**L+R**, **L** or **R**) that chooses which ear the list edits.
- The **audio player**, docked at the bottom of the panel.

## Building an EQ by hand

In the filter list, press **Add** to add a filter. Each filter has:

- **Type** — Peaking (a bump or dip centered on a frequency), Low Shelf (everything below a corner), High Shelf (everything above a corner).
- **Frequency** — where on the X axis the filter is centered.
- **Gain** — positive values boost, negative values cut (in dB).
- **Q** — how wide or narrow the effect is. Higher Q = narrower.

The **×** at the end of a row removes that band. The **⋯** menu beside **Add** sorts the bands by frequency or deletes all of them at once. Deleting all bands asks first, and removes the left- and right-only bands along with the shared ones; undo brings them back. If the site offers its own filters, **Add** opens a menu that lists them: see [Site filters](../features/equalizer.mdx#site-filters).

As you adjust, the graph updates live — you'll see a new curve appear showing the device-plus-EQ combination, so you can compare the corrected curve against your target in real time. Preamp gain is calculated automatically to prevent digital clipping when you add lots of boosts.

The minimum viable workflow is:

1. Pick a loaded device in the device selector.
2. Flip the enable switch on.
3. Add a filter, set it to Peaking, drag it to the frequency you want to fix, and set the gain.
4. Check the graph to see the corrected curve land on (or close to) the target.

## Per-channel EQ (L / R)

No two drivers measure identically. Most of the time you want to leave that alone — the small
left-to-right difference is part of how your unit sounds, and correcting the average is enough. But
if one ear is noticeably quieter, or you want both ears to land on the target rather than merely
their average, you need the two channels equalized separately.

That's what the **channel switch** at the top of the filter list is for:

- **L+R** — bands that apply to both ears. This is the default and what every EQ did before this
  feature existed.
- **L** or **R** — bands for that ear only, applied *on top of* the shared ones.

Switching to **L** or **R** shows only that ear's bands, with a note underneath telling you how many
shared bands also reach it. If the graph was showing the averaged curve, it expands to draw L and R
separately so you can see what you're doing. To move an existing band between buckets, open it with
its chevron and use **Applied Channel**.

### Correcting channel imbalance

1. Load your headphone and select it in the Equalizer panel.
2. Pick a target on the **AutoEQ** tab.
3. Switch the channel selector to **L**, run AutoEQ. Switch to **R**, run it again.

Each run only replaces its own bucket, so the two solutions coexist. Both ears now land on the
target and the imbalance is gone.

To keep the imbalance and just fix the overall tuning, stay on **L+R** — AutoEQ there works from the
average, which leaves the difference between the channels untouched.

:::note[Where per-channel EQ applies]
The graph, the audio preview and the exported filter file all carry the full per-channel EQ. **Most
hardware EQs do not** — they have one set of bands for both ears, so a push sends the shared bands
only and tells you how many left/right bands it skipped. A few devices hold a set per ear and take
all of it: see [Hardware EQ](../features/device-peq.mdx#left-and-right).
:::

## AutoEQ

If you don't want to hand-design filters, open the **AutoEQ** tab:

1. **Pick a target** to match in the selector at the top of the tab (any loaded target).
2. Press **Run AutoEQ**. It analyzes the difference between the device and the target and puts a set of filters that minimizes it in the filter list.
3. Tweak the filters from there if you want.

AutoEQ can optionally include Low Shelf / High Shelf filters in its output as well as Peaking, which usually produces a flatter match with fewer bands. The two shelves count against the band total, so a ten-band run with shelves on is eight peaking filters plus the pair.

The fit mode picks between **Exact match**, the default, which fits the curve's full shape up to 20 kHz the way the graph shows it, and **Treble-safe**, a careful approach that broadly adjusts the high-frequency range, minimizing errors caused by fit conditions and physical anatomy. See [Fit mode](../features/equalizer.mdx#fit-mode) for when to choose which.

After the first run the button reads **Recalculate**, and the **Auto-apply** switch beside it re-runs AutoEQ whenever the target or the options change — handy while tilting a target to taste. Editing the filters by hand switches it off. See [Auto-apply](../features/equalizer.mdx#auto-apply).

With a graphic-EQ preset active, AutoEQ optimizes the gain of each fixed band — the frequency and Q inputs disappear, because the preset already sets them.

AutoEQ follows the channel switch: on **L+R** it works from the averaged curve, and scoped to one ear it works from that ear's measurement and replaces only that ear's bands.

## Audio preview

The audio player is docked at the bottom of the Equalizer panel. Open its sheet with the chevron on its bar, pick a source — noise, a tone, a sweep, or your own audio files — and press **Play**. The **EQ Effect** switch in **Playback options**, the button at the end of the source row, turns the EQ off in the player only, a quick way to A/B the corrected and uncorrected sound. See [The audio player](../features/equalizer.mdx#the-audio-player) for every control and for playing your own files.

:::caution[Browser autoplay]
Most browsers block audio from starting automatically until you interact with the page. If the player seems dead when you hit play, click anywhere on the page first, then try again. This is a browser policy, not a tool bug.
:::

The player uses the Web Audio API, so CPU usage goes up slightly while it's running — particularly with many EQ bands.

Playback continues across panel switches — switching to the Graph or Device panel won't stop the audio. Return to the Equalizer panel and press **Pause** on the player's bar when you're done.

The player also shows up in your system's media controls — Control Center and the lock screen on
iOS, the media notification on Android, and the media overlay and media keys on desktop — so you
can pause or resume it from there, or with your headphones' play/pause button, and skip between
your audio files. On iPhone and iPad it also plays with the silent switch on.

When a [Hardware EQ](../features/device-peq.mdx) device is connected in this browser, the player leaves the EQ to it: the device already applies the list to whatever it plays, and applying it here too would play it twice. The player's **EQ Effect** switch turns off, and a line above the volume slider names the device. **Apply it here instead** takes the EQ back for the player, for when your sound doesn't go through that device. If the device doesn't hold your latest edits yet, the line says so, and what you hear is what the device holds. Holding <kbd>\\</kbd> can't lift the device's EQ, so while the player plays it only shows a message; use **Device EQ** to hear the sound without it.

A device linked through [uniPEQ](../features/unipeq-link.mdx) is treated the same way when you started uniPEQ with **Open uniPEQ**, since it then runs on this machine. Joined by QR code or typed code, it may be on another machine, so the player keeps applying the EQ and asks whether you're listening through it. Choose **Leave the EQ to the device** if you are. The answer is remembered for that device until you reload the page.

### Fixed headroom \{#fixed-headroom\}

The preamp follows your bands: raise one band's boost and the preamp drops, so everything else gets quieter. That is right for the exported EQ, but it makes it hard to judge a small change by ear. Turn on **Fixed Headroom** in the player and it plays 12 dB below full level instead, whatever the automatic preamp is, so a band you change is the only thing that changes. A flat EQ and the **EQ Effect** switch's bypass play at that level too.

- It is quieter than before, by up to 12 dB: the difference between 12 dB and the automatic preamp. Turn your volume up as needed. Leave it off if your source can't make up the difference.
- An EQ that boosts more than 12 dB still gets the lower preamp it needs, so the player doesn't clip in either mode.
- Only the player is affected. The preamp in the band list, in an exported file and written to a device stays automatic.
- The switch is unavailable while a device applies the EQ (above), since the device then applies its own preamp. The level changes by up to 12 dB when a device takes the EQ over or hands it back, so lower your volume before you switch.
- The **Spectrum** overlay shows what the player plays, so it draws lower with the switch on.
- Your choice is remembered in this browser.

## Hardware EQ — push EQ to a device \{#device-peq\}

Some USB DACs, Bluetooth adapters, and even a few headphones have **onboard parametric EQ slots** that apply EQ in hardware instead of in software. **Hardware EQ**, on the **Device** tab, lets modernGraphTool talk directly to those devices — over USB, Bluetooth or your local network — and push your filter list into the device's own EQ memory, or pull the device's current EQ into the filter list. Unplug your computer and the EQ stays loaded.

Once connected, the device's limits — band count, gain range and so on — become the EQ constraint: bands it can't hold are marked, and before anything is written you see what the device will actually get.

It needs a Chromium-based browser — **Chrome, Edge or Opera**. Firefox and Safari lack the device APIs it relies on, so the tab shows a compatibility notice there instead. Supported devices and connection types are in [Hardware EQ](../features/device-peq.mdx).

## Import and export

You can **export** your current filter set as a text file (compatible with common EQ formats) and **import** one back in later. Useful for:

- Sharing a specific EQ with someone else.
- Keeping a library of presets for different headphones.
- Moving an EQ between modernGraphTool and a system-wide EQ application.

**Import EQ** and **Export EQ** sit under the filter list. **Export EQ** is a menu with two formats, **Export as Parametric EQ** and **Export as Graphic EQ (Wavelet)**. See [Importing filter files](../features/equalizer.mdx#importing-filter-files) for format details.

Per-channel bands survive the round trip. The exported file uses Equalizer APO's `Channel:` syntax — a `Channel: ALL` section for the shared bands, then `Channel: L` and `Channel: R` — and import reads it back into the same buckets. An EQ with no per-channel bands exports without any `Channel:` lines at all, exactly as before, so existing presets and other tools are unaffected.

The **Graphic EQ** export is a single curve for both ears, with no channel syntax and no way to switch a band off. It writes only the shared bands that are turned on: disabled bands are left out, and so are `L` / `R` bands, with a warning saying how many were dropped. Its menu item is unavailable until at least one shared band is on.

---

Next: [Sharing and exporting](./sharing-and-exporting.mdx).