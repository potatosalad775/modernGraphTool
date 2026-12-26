---
title: modernGraphTool v2 Changelog
editUrl: true
head: []
template: doc
sidebar:
  order: 11
  label: Changelog
  hidden: false
  attrs: {}
pagefind: true
draft: false
---

### v2.4.6
- Feat: A site filter in the Equalizer can now be a tilt: one slider, in dB per octave, for the slope of the whole curve. On the graph it is a lever with a grip at each end, which you drag up or down. See [Site filters](./features/equalizer.mdx#site-filters). (#191, #194)
- Feat: The **−** and **+** buttons beside a curve now move it by 0.1 dB instead of 1 dB. Hold one to speed up to whole dB. See [Y-offset](./guide-for-users/working-with-curves.mdx#y-offset). (#189)
- Feat: The `description` of a filter in `EQUALIZER.FILTERS` or `TARGET_CUSTOMIZER.FILTERS` can now have formatting, links, paragraphs and a text per language. It is read as HTML, so write `&lt;` for a plain `<`. See [Filter descriptions](./guide-for-admins/customize-page.mdx#filter-descriptions). (#190)
- Feat: The shipped `config.js` now offers four site filters (Tilt, Bass, Ear gain and Treble) and adds the Harman MoA 2025 filters to the target customizer. A `config.js` of your own is not affected. See [`FILTERS`](./guide-for-admins/customize-page.mdx#filters).
- Feat: Hardware EQ is updated to eqcaps 0.7, which adds support for devices with a Walkplay CX31993 or a KT0210 chip.
- Fix: `LANGUAGE_LIST`, `ENABLE_I18N: false` and `ENABLE_SYSTEM_LANG_DETECTION: false` now work as documented. If your `LANGUAGE_LIST` names only some languages, the others are no longer offered. See [`LANGUAGE`](./guide-for-admins/customize-page.mdx#language). (#198)
- Fix: A target in a share link or in `INITIAL_TARGETS` is now matched by its whole name. Before, part of a name could load a different target. See [`INITIAL_TARGETS`](./guide-for-admins/customize-page.mdx#initial_targets). (#198)
- Fix: A device with `samples: N` in `phone_book.json` now follows `SAMPLES.DEFAULT_DISPLAY` and its brand's `defaultSamples`, so it may be drawn differently than before. See [`SAMPLES`](./guide-for-admins/customize-page.mdx#samples). (#198)
- Fix: The tool now starts in a browser that blocks site storage, and the device list no longer stays empty when `phone_book.json` is slow to load. (#198)
- Fix: A measurement file that is missing or has no data now shows an error instead of adding an empty curve, and a device's variant without a suffix now always loads its own file. (#198)
- Fix: The channel you picked for a device, the graph's pan and its Y scale no longer reset when you change something else, such as an EQ band. (#198)
- Fix: EQ bookmarks saved in another tab are no longer overwritten, and an EQ constraint picked while a device is connected stays after you disconnect it. (#198)
- Fix: In the audio player, a narrow listening range no longer plays louder than it should. (#198)
- Fix: The [Config Editor](/config-generator) and the [phone_book.json Editor](/phone-book-editor) no longer drop or add settings when you import a file and export it again, such as `PANEL_POSITION` or a brand's `defaultSamples`. (#199)
- Fix: The number boxes of the [Theme Generator](/theme-generator) now take two-digit and decimal values as you type them. (#199)

### v2.4.5
- Feat: A curve's line style is now picked from drawn samples, such as dotted or dash and dot, in place of the Tick and Space numbers. Targets start with one of these styles, so a changed one can be set back. See [Per-curve color and line style](./guide-for-users/appearance-and-language.mdx#per-curve-color). (#179)
- Feat: On an iPhone or iPad, **Screenshot** now opens the share sheet, where you can save the image to Photos or send it to another app. Before, Safari's **View** option did nothing. See [Screenshot](./guide-for-users/sharing-and-exporting.mdx#screenshot). (#183)
- Fix: An exported screenshot now uses the same font as the page, so a long name no longer runs out of its legend pill. Before, the image fell back to a system font. See [Screenshot](./guide-for-users/sharing-and-exporting.mdx#screenshot). (#181)

### v2.4.4
- Feat: In the legend and the pointer readout, only a device's name is bold now. A variant's `suffix`, such as `Foam Tip`, follows it at regular weight, so you can see where the name ends. See [`LABEL`](./guide-for-admins/customize-page.mdx#label). (#178)
- Fix: In the legend, a sample set drawn for more than one channel is now listed run by run, and each curve has its own line sample. Before, a run's second channel had none. See [`LABEL`](./guide-for-admins/customize-page.mdx#label). (#174)
- Fix: A sample set's own average now reads `Set average` in the legend and the pointer readout. Before, it could read `AVG`, which is also the name of the channel that averages left and right. (#174)
- Fix: The pointer readout lists a sample set's curves in the legend's order. On a narrow phone, a long row keeps its channel and shortens the name, so the left and right rows no longer read the same. (#177)
- Fix: The legend shows a sample set's caption as it is written again, parentheses included. See [Sample Sets](./guide-for-admins/manage-data.mdx#sample-sets). (#178)
- Fix: A share link that names the same run of a sample set twice now draws that curve once. (#177)

### v2.4.3
- Feat: A filter's tooltip and info button in a target's **Pref. Adjustment**, and a site filter's in the Equalizer, now show its Q after its type and frequency, such as "Low Shelf, 105 Hz, Q 0.707".
- Feat: The legend on the graph is redesigned as tinted pills. Each item gets one pill in a light tint of its colour, with its name in bold and, on a line under it, a word for each of its curves followed by a short sample of its line in its own colour, dash and thickness: `Left` and `Right` for channels, the label of each run of a sample set, `With EQ` and `Before EQ` for the EQ pair. Before, each channel took a row of its own. Names are in the text colour rather than the curve's, which was hard to read for pale colours. Targets stay neutral, with their dashed sample after the name or after their adjustments, so targets that share one grey can be told apart by their dashes. A dashed sample is as long as its own pattern needs to end on a whole repeat, up to 3.5 times the text size; a pattern longer than that is cut there. (#169)
- Feat: The legend text is smaller: 11 units by default (`TEXT_SIZE`, was 14), with names at weight 650 (`TEXT_WEIGHT`, was 600). The legend has the same structure and the same text size on a phone as on a wide screen, so a screenshot looks the same from either. Set the new `VISUALIZATION.LABEL.ENLARGE_ON_PHONE: true` to draw its text larger on a phone instead (at least 9 screen pixels tall). A set's caption follows the name when it fits and moves to a line of its own when it does not, and samples wrap to a second line before anything is cut short. (#169)
- Feat: The legend shows at most 10 lines at every width, counting every line of a pill, and fewer where the pills would stand taller than the plot. A pill is shown whole or stands in the `+N more` pill that ends the list. Set the limit with the new `VISUALIZATION.LABEL.MAX_ROWS`. See [`LABEL`](./guide-for-admins/customize-page.mdx#label). (#169)
- Feat: The new `VISUALIZATION.LABEL.BACKGROUND_OPACITY` sets how solid the background of a legend pill is, from 0 to 1. It is 0.8 by default, so a curve that runs behind the legend, such as an open-back headphone's bass roll-off, shows through. See [`LABEL`](./guide-for-admins/customize-page.mdx#label).
- Feat: The pointer readout is now one card: the frequency, then each curve with its line sample, its name and its value in a column on the right. It lists each channel and run on a row of its own, named with the same words as the legend, as many rows as the plot has room for and at most 7 on a phone; a `+N more` line stands for the rest. The card stays beside the pointer and inside the plot. (#169)
- Feat: Targets no longer all start in the same gray. The first target on the graph keeps the neutral gray, and each further one gets its own muted shade, far less saturated than a measurement's color, so several targets can be told apart at a glance. (#169)
- Feat: A site can set the color a target starts with, by name, with the new `TRACE_STYLING.TARGET_TRACE_COLOR`. See [`TRACE_STYLING`](./guide-for-admins/customize-page.mdx#trace_styling). (#169)
- Refactor: The Equalizer no longer shows a notification each time the preamp is lowered to prevent clipping. It came up again and again while trying out a band's gain, and covered part of the graph on a phone. Instead, the digits of the preamp above the band list now roll to the new value, and a screen reader announces the lower preamp once the edits have settled. (#170)
- Refactor: The rig description and the baseline label now sit just over the +20 dB line of the default scale instead of just under it, and the watermark in the shipped `config.js` just under the −20 dB line (`POSITION.UP: "28"`, was `"43"`), just above the bottom of the legend. This leaves the middle of the graph to the curves. A `config.js` of your own keeps the watermark position it sets. (#169)
- Fix: The legend now sits 45 units in from the side and 21 from the top or bottom of whichever corner `LABEL.LOCATION` names. Before, the default offsets suited the bottom-left corner only and put a legend in a right-hand corner partly off the plot. A `POSITION` key set in `config.js` keeps its value. (#169)

### v2.4.2
- Feat: On a phone, a curve's color picker, a device's channel and sample selector and a target's **Pref. Adjustment** now open as a sheet at the bottom of the screen, so the graph stays in view while you change them. Before, they were small popovers, and the sample selector covered part of the graph. A wider screen keeps the popover. See [On a phone](./guide-for-users/working-with-curves.mdx#on-a-phone).
- Feat: On a touch screen, the checkboxes, number boxes and sliders in those three panels are larger and easier to hit with a finger.
- Feat: A device with a description now has an info button under its color square in the Graphs panel. It opens the whole description with the device's price and links, so a visitor who opens a shared graph can read it without looking the device up in the Devices panel. See [Device info](./guide-for-users/working-with-curves.mdx#device-info). (#157)
- Feat: In the Devices panel, a description that is cut short now has a **More** button, which opens the whole text in place, and a **Less** button to close it again. Before, the rest could only be read in the hover tooltip, which a touch screen does not show. (#157)
- Feat: In a target's **Pref. Adjustment**, hovering a filter's name now shows the whole name with the filter's type and frequency, such as "Low Shelf, 105 Hz"; a Tilt filter shows its name alone. On a touch screen, the filter's info button holds the type and frequency. A site filter's name in the Equalizer has the same tooltip.
- Fix: A site filter's name in the Equalizer is no longer cut short on a phone or a narrow panel. Its row now has two lines: the name and the gain box on the first, the gain slider across the second. The filter's type and frequency moved behind its info button, which every site filter now has. Before, the slider shared the name's line and left it little room. See [Site filters](./features/equalizer.mdx#site-filters).

### v2.4.1
- Feat: A site filter in the Equalizer has a gain slider beside its gain box, as a Graphic EQ band has. Its type and frequency now sit under its name. See [Site filters](./features/equalizer.mdx#site-filters).
- Feat: The audio player's sheet now better fits a phone. It lies over the panel and is only as tall as what it holds, so with a tone or a single file most of the panel stays in view and the bands stay editable. In a wide sheet, the track list sits beside the controls, with the playing track's cover art, artist and album above them. Its sliders are also easier to drag with a finger. See [The audio player](./features/equalizer.mdx#the-audio-player). (#163)
- Feat: In the audio player, **Playback options** now open from a button at the end of the source row, and **Add files** and **Add folder** are one **Add** menu. (#163)
- Feat: When the audio player can't play some files, one notification now counts them and names their format, such as "Couldn't play 3 files. This browser may not support ALAC." Before, each file got its own notification, which named no format. (#163)
- Fix: A filter in `TARGET_CUSTOMIZER.FILTERS` that the app can't use is now skipped, with a warning in the browser console, as in `EQUALIZER.FILTERS`. That is a shelf or peak without a `freq` and `q` above 0, or a filter without an `id` or a `name`. Before, a shelf or peak without a `freq` or `q` got a slider that moved but changed nothing. See [`TARGET_CUSTOMIZER`](./guide-for-admins/customize-page.mdx#target_customizer).
- Fix: Dragging a site filter's point on the graph now moves it only up and down, and its cursor shows that. Before, the point followed the pointer sideways and jumped back on release, though the frequency never changed, and a peak filter could end the drag on the wrong gain.
- Fix: A site filter's point on the graph now stops at the filter's `min` and `max` and moves in its `step`, as the filter's gain does. The arrow keys move it by that step too. Before, they moved it by 0.1 dB, which a filter with a larger step rounded back to the gain it had.
- Fix: A number written in quotes in `EQUALIZER.FILTERS` or `TARGET_CUSTOMIZER.FILTERS`, such as `freq: "105"`, is now read as that number, also by the [Config Editor](/config-generator). Before, `EQUALIZER.FILTERS` skipped such a filter, and a quoted `min`, `max` or `step` fell back to its default.

### v2.4.0
- Feat: The Equalizer panel is redesigned. Its sections are now tabs (**Filters**, **AutoEQ**, **History** and **Device**) instead of an accordion, and on a wide panel the filter list stays visible beside them.
- Feat: The band list is tidier. **Add** sits beside a **…** menu with **Sort bands**, **EQ constraint** and **Delete all bands**, and **Export EQ** is one menu for both file types.
- Feat: The audio player is docked at the bottom of the Equalizer panel, so it is in reach from every tab. The **Stop** button is gone: pause instead.
- Feat: The audio player takes several files at once, or a whole folder in browsers that can open one. It shows each track's title, artist and cover, and has previous and next buttons. (#149)
- Feat: The audio player has a **Fixed Headroom** switch, which keeps the volume steady while you change bands. See [Fixed headroom](./guide-for-users/equalizing.mdx#fixed-headroom). (#148)
- Feat: A site can offer its own named filters in the Equalizer with the new `EQUALIZER.FILTERS`. Visitors add one from the arrow beside **Add** and change only its gain. See [`FILTERS`](./guide-for-admins/customize-page.mdx#filters). (#153)
- Feat: A filter in `TARGET_CUSTOMIZER.FILTERS` can set its own slider range with `min`, `max` and `step`. See [`TARGET_CUSTOMIZER`](./guide-for-admins/customize-page.mdx#target_customizer). (#147)
- Feat: Two variants of one phone can show the same suffix when a `description` tells them apart, instead of the second one becoming `Foam 2`. See [Sample Sets](./guide-for-admins/manage-data.mdx#sample-sets). (#154)
- Refactor: Buttons, inputs and sliders now share one size and style across the tool, and are larger on touch screens. (#158)

### v2.3.8
- Fix: AutoEQ's **Gain Range** now limits each band on its own, as in CrinGraph. Before, its maximum also capped the boost of the whole EQ. In **Exact match**, bands can now stack past the range where a curve falls far below the target, usually a treble that rolls off, so some fits boost more and get a lower preamp. **Treble-safe** aims for at most 6 dB of boost across the whole EQ, AutoEq's own limit, whatever the range says. Graphic EQ presets follow the same rules. If a fit gets too quiet, lower the range's maximum or switch to Treble-safe. See [Fit mode](./features/equalizer.mdx#fit-mode).
- Fix: Hardware EQ now also warns that a device may clip when its preamp can't go as low as the bands' boost needs. Before, it warned only for devices that take no preamp at all.

### v2.3.7
- Feat: Hardware EQ now shows a device's own settings next to **Device EQ**: headroom, crossfeed, DAC filter, output gain, USB mode and more, depending on the device. A setting applies as soon as you change it. If a setting restarts the device, the panel asks first and reconnects afterwards. See [Device settings](./features/device-peq.mdx#device-settings).
- Feat: A device with more than one EQ, such as the Qudelix 5K with its user EQ and headphone EQ ("SPK EQ"), gets an **EQ** row. It picks the EQ that **Device EQ**, **Read**, **Write**, auto-write and the band list's limits use. See [Devices with more than one EQ](./features/device-peq.mdx#devices-with-more-than-one-eq).
- Feat: On a device that keeps its presets as a list, such as the Topping DX5 II and DX9 Discrete, **Device EQ** lists the presets under their names on the device. **New**, **Rename** and **Delete** buttons add to that list and change it. See [Adding, renaming and deleting presets](./features/device-peq.mdx#adding-renaming-and-deleting-presets).
- Feat: A device with a separate set of bands for each ear, such as the Qudelix headphone EQ and the Topping DX5 II, now gets the full per-channel EQ. **Write** sends each ear the L+R bands plus that ear's own bands, **Read** brings back both ears, and the **Channel** switch stays available. Other devices still get the L+R bands only. See [Left and right](./features/device-peq.mdx#left-and-right).
- Feat: The [uniPEQ link](./features/unipeq-link.mdx#while-linked) now carries all of the above for a device connected in uniPEQ: left- and right-only bands, the device's preset list, its settings and its EQs. This needs a recent uniPEQ. With an older one, the link works as before.
- Feat: When a phone's `variants[]` names every measurement in its `file` (and `hptfs`), the variant picker now follows the order of `variants[]`, and its first entry is the default curve. A `variants[]` that names only some of them keeps the old order. The browser console warns about a phone that has `variants` but no `file`, and about a phone whose first variant isn't the first entry of `file`, because squig.link and CrinGraph would open a different one. See [Sample Sets](./guide-for-admins/manage-data.mdx#sample-sets).
- Fix: The [phone_book.json Editor](/phone-book-editor) now exports the phone-level `file` and `suffix` alongside `variants[]`, and no longer warns on import that it would drop them. A phone without `file` was missing from squig.link's cross-site search, along with every phone after it in the same file, and CrinGraph couldn't read it. If the Editor converted your `phone_book.json` before, export it again.
- Fix: Some devices report that their EQ has changed since a preset was loaded. A Qudelix does this after any edit, including one made in its own app. These devices now show **Unsaved EQ** under **Device EQ**, and **Read** and **Write** use the EQ the device is playing. Before, the panel showed the first preset instead, **Read** was unavailable, and **Write** saved over that preset. See [Device EQ](./features/device-peq.mdx#device-eq).
- Fix: Hardware EQ's controls now keep keyboard focus while the device is busy, instead of losing it. A setting slider released during a write is applied once the device is free.
- Fix: Over the uniPEQ link, pressing a button again while uniPEQ is still busy no longer causes an error notification. The status line no longer shows an old error or setting message after uniPEQ writes.
- Fix: Over the uniPEQ link, the Equalizer no longer says the preamp was auto-reduced when uniPEQ's fixed preamp is in use. Instead, it warns for each channel when that preamp leaves less headroom than the bands' boost.
- Fix: A band's gain now shows at most two decimals and its Q at most three, so a Q read from a device shows as `0.707` instead of `0.70703125`.
- Fix: The tone generator now glides between slider positions instead of stepping. Below 150 Hz it moves in 0.1 Hz steps, so every slider position changes the pitch. A move of more than an octave still jumps.

### v2.3.6
- Feat: The runs of a sample set are now drawn in graded shades of the curve's color, the first run darkest, instead of all in one color. Recoloring the curve recolors its runs too. They stay faint behind the average, and are drawn solid once the average is hidden. See [Sample selector](./guide-for-users/working-with-curves.mdx#sample-selector-for-devices-measured-more-than-once). (#134)
- Feat: Hardware EQ is updated to eqcaps 0.6, which adds support for Topping devices and more.
- Refactor: AutoEQ is updated to turboEQ 0.3.1, which is up to twice as fast and fixes a rare error that occurred during exact-match peaking-only runs.
- Fix: A fractional `reviewScore` such as `4.3` now fills exactly that much of the five-star row. Before, it was rounded down to the nearest half star, and the half star was an emoji drawn in its own size and color. (#135)

### v2.3.5
- Feat: Added a **Delete all bands** button above the Equalizer's filter list. It asks first, also removes the left- and right-only bands, and can be undone. (#117)
- Feat: Added a **Single-key shortcuts** setting in the Misc panel. Switch it off if the <kbd>1</kbd>–<kbd>4</kbd> panel keys or the <kbd>\\</kbd> hold get in the way of typing or voice control. These keys are now also skipped while a dropdown has focus. See [Keyboard and focus](./guide-for-users/interface-tour.mdx#keyboard-and-focus).
- Feat: Keyboard and screen reader support was reworked across the tool. There are skip links to the controls and the graph, the divider between the graph and the panel moves with the arrow keys, each curve's buttons are announced with the curve's name, and the site selector has a filter field and arrow-key navigation. Animations follow the reduced-motion setting, and the page declares the selected language to screen readers and browser translation.
- Feat: With `PREFERRED_DARK_MODE_THEME: "system"`, the theme now keeps following the device's light or dark setting until a visitor picks one. Dark mode is applied before the page first paints, so a dark page no longer flashes light while loading.
- Feat: The default `theme.css` has a higher-contrast palette. Every color role keeps 4.5:1 against its `-content`, secondary text keeps 7:1, and a `prefers-contrast: more` block raises the light theme's colors to 7:1. Two tokens are new: `--color-scrim` (the veil behind dialogs, the mobile menu and the tour) and `--color-rating` (rank stars). An existing `theme.css` keeps its own colors and works without the new tokens. See [Customizing Page Styles](./guide-for-admins/customize-page.mdx#customizing-page-styles-themecss).
- Feat: The [Theme Generator](/theme-generator) exports the new tokens and fills the `prefers-contrast: more` block with 7:1 versions of your colors. It shows each color's contrast as you pick it, previews the increased-contrast palette, and **Random All** only rolls colors that keep 4.5:1.
- Feat: Added `TOPBAR.TITLE.ALT`, the site's name as plain text, for screen readers when the title is an image or HTML. The sample `config.js` title is now a `<span>`: don't use heading tags (`<h1>`–`<h6>`) in an HTML title. See [TOPBAR documentation](./guide-for-admins/customize-page.mdx#topbar).
- Feat: A CDN deployment can now be pinned to one exact release with `CDN_MODE.VERSION`. With `BOOT_INTEGRITY` as well, it only starts from files whose hashes are written in your own `index.html` and `config.js`. Unpinned sites now also check each script and stylesheet of a release against its hash. See [Pinning a release](./guide-for-admins/deployment/cdn.mdx#pinning-a-release).
- Feat: Every release now ships recommended security headers, a Content-Security-Policy among them, switched off: as commented lines in `.htaccess`, and as a commented `<meta>` tag in the `index.html` of the CDN release and the GitHub Pages template. Trusted Types can be added on top. See [Security Headers](./guide-for-admins/deployment/security-headers.mdx).
- Feat: The bundled `.htaccess` now sets cache lifetimes and compression on Apache. See [Caching and compression](./guide-for-admins/deployment/prebuilt.mdx#caching-and-compression).
- Feat: Hardware EQ now checks a network device's address before connecting (an IP address or a `.local` name, with an optional port), connects on Enter, and tells you when the browser can't reach the device. See [Network devices](./features/device-peq.mdx#network-devices).
- Feat (squig-link): Analytics now reports to squig.link's shared Tag Manager container with no ID needed, and `ANALYTICS_MEASUREMENT_IDS` also accepts `GTM-` containers of your own. Visitors get a **Usage statistics** switch in the Misc panel, a browser that sends Global Privacy Control loads no analytics, and the new `ANALYTICS_CONSENT` sets what Consent Mode starts from. See [Analytics and consent](./features/squiglink-integration.mdx#analytics-and-consent).
- Fix (squig-link): Fixed an issue where analytics events aren't properly sent to Google Tag Manager.
- Fix (squig-link): Fixed an issue where shop link's sale price weren't properly shown in certain conditions.
- Fix: An uploaded measurement used as the EQ source is now dimmed while you equalize, like any other source. (#115)
- Fix: A new EQ curve now starts at its source's Y-offset, and the band handles on the graph stay on the curve when it has an offset. (#116)
- Fix: Changing the language now keeps the selected devices, targets and EQ, also with `URL.AUTO_UPDATE_URL` off. (#119)
- Fix: Holding a Y-offset button now makes one undo step instead of one per tick.
- Fix: A damaged share link no longer stops the page from loading. The parts that can't be read are skipped.
- Fix: `reviewLink`, `shopLink` and `links[]` URLs in `phone_book.json` now keep query parameters such as `&tab=` and `&lt=`. A `reviewLink` or `shopLink` that isn't an `http(s)` address is ignored.
- Fix: Cross-site search no longer fails when the main index stalls but a mirror answers. It skips malformed rows instead of stopping, and a load that fails is reported instead of loading forever.
- Fix: Databases that were unreachable now carry an **Unverified** badge in the site selector, with a note under the list, instead of being dimmed.
- Fix: Error notifications now stay until dismissed, and a repeated one shows once. Dialogs and popovers taller than the screen scroll inside instead of being cut off.
- Fix: When the browser blocks copying, the share button now shows the link so you can copy it yourself.
- Fix: Uploading now refuses a file over 5 MB, or more than 40 files at once, with a message instead of trying to read them.
- Fix: The Enter or Escape that finishes typing with an IME (Korean, Japanese, Chinese) no longer also submits or cancels the field.
- Refactor: A screenshot taken in dark mode now uses the light colors of your `theme.css` instead of built-in ones.
- Refactor: Faster startup. The Equalizer panel now loads on demand, and the hover readout, Y-axis drag and cross-site search do less work.

### v2.3.4
- Feat: While a Hardware EQ device is connected, the audio player leaves the EQ to the device, so what it plays isn't equalized twice. **Apply it here instead** takes the EQ back for the player when your sound doesn't go through that device. A device linked through uniPEQ is treated the same way if you started uniPEQ with **Open uniPEQ**. If uniPEQ joined by QR code or typed code, the player asks whether you're listening through the device. See [Audio preview](./guide-for-users/equalizing.mdx#audio-preview).
- Feat: The hover readout now shows a curve's Y-offset after its value, such as `72.4dB (+1)`. See [Inspection mode](./guide-for-users/graph-controls.mdx#inspection-mode).
- Fix: Searching now also narrows the brand list to brands with a matching device. A selected brand stays listed. (#106)
- Fix: Removing the curve you baselined now returns the graph to the normal view, and undoing the removal brings the baseline back as it was.
- Fix: Undoing a Target Customizer adjustment now restores the sliders along with the curve. Opening the customizer or switching panels no longer adds undo entries that change nothing.
- Fix: Redo now works with Shift+Z and with Caps Lock on. Holding <kbd>\\</kbd> now works on keyboard layouts that type a backslash with AltGr or Option, and ends properly when Shift is released first.
- Fix: Switching the Equalizer on or off during a <kbd>\\</kbd> hold now sticks after you release the key, and no longer ends the hold.
- Fix: Undoing an EQ file import now also brings back the EQ constraint that the import turned off.
- Fix: Graphic EQ export now skips bands that aren't filled in, and is no longer offered for a list that only has incomplete bands.
- Fix: Resonant low-pass and high-pass bands (Q above 0.707) now get preamp headroom for the peak at their corner frequency.
- Fix: When AutoEQ can't run, the reason now shows as a translated notification instead of a browser alert.
- Fix: The hover readout no longer lists a hidden average curve, and lists an EQ source run only once. A ghosted EQ source run now has its graph label.
- Fix: Shortcut labels in the keyboard shortcut bar no longer show a doubled `+`.

### v2.3.3
- Feat: Button and switch tooltips now follow the theme and the selected language, open faster, and also open on keyboard focus. Buttons with a visible text label only show a tooltip when it adds something, and screen readers announce them by that label.
- Feat: `COLLAPSE_TARGET_LIST_ON_INITIAL` can now be set separately for each layout with `{ DESKTOP: …, MOBILE: … }`; `true` or `false` still applies to both. The sample `config.js` now starts expanded on desktop and collapsed on mobile. A visitor's own toggle is kept for the rest of the visit. See [COLLAPSE_TARGET_LIST_ON_INITIAL documentation](./guide-for-admins/customize-page.mdx#collapse_target_list_on_initial).
- Feat: The device type headings in the site selector and cross-site search results are now translated.
- Fix: Hardware EQ no longer writes to presets the device lists as built-in. They can still be played and read, and the panel asks you to pick another preset to write. See [Device EQ](./features/device-peq.mdx#device-eq).
- Fix: Hardware EQ now shows the right state on devices that keep their EQ switch separate from the current preset, such as the Fosi DS3. With the EQ off, **Device EQ** shows Off and **Read** still reaches that preset.
- Fix: When only the firmware tells devices apart, such as the 8- and 32-band Fosi DS3, Hardware EQ now asks the device first and only asks you if it doesn't answer.
- Fix: Devices that restart to save now reconnect by themselves. **Reconnect** only appears if the device doesn't come back. See [Writing automatically](./features/device-peq.mdx#writing-automatically).
- Fix: A device that is unplugged or goes out of range is now disconnected right away. Your own EQ constraint comes back, and your bands stay as they are.
- Fix: Uploaded targets now behave like other targets: they're listed first, and their labels no longer carry a channel tag. (#99)
- Fix: The page no longer ends up taller than the screen on Android Chrome. (#98)
- Fix: The site selector now supports keyboard navigation, and its group headings stay visible while scrolling a long list.

### v2.3.2
- Feat: Top bar links that don't fit now move into a **More** menu, starting from the end of `TOPBAR.LINK_LIST`, so list the most important links first. See [TOPBAR documentation](./guide-for-admins/customize-page.mdx#topbar).
- Fix: The color picker's **Random** button no longer picks the curve's current color again, and skips colors already used by other visible curves. Once the palette runs out, it generates colors that stay readable against the theme's graph background. The built-in Okabe-Ito palette drops its black, which disappeared on dark themes. See [TRACE_STYLING documentation](./guide-for-admins/customize-page.mdx#trace_styling).
- Fix: Duplicate entries in `config.js` (such as a target listed twice in `TARGET_MANIFEST`) or repeated variant suffixes in `phone_book.json` no longer crash the page. The first entry is kept, later duplicate suffixes get a number, and the browser console names what was skipped. See [Variations](./guide-for-admins/manage-data.mdx#variations-grouping-multiple-data-files-under-one-phone-name).
- Fix: The search tip popover no longer overflows the screen.
- Docs: Added a [Deterring Data Scraping](./guide-for-admins/protect-data.mdx) guide with server rules that make bulk-downloading measurement files harder.

### v2.3.1
- Feat: Added REW's **Var** (Variable) and **Psy** (Psychoacoustic) smoothing to the smoothing button, after the fixed fractional-octave values. They match the same smoothing in REW. See [Smoothing](./guide-for-users/graph-controls.mdx#smoothing).
- Feat: Search now leaves out devices that contain a word starting with `-`. For example, `earphones -pro -plus -max` lists only the plain Earphones. See [Excluding words](./features/cross-site-search.mdx#excluding-words).
- Feat: Smoothing now matches REW's fractional-octave smoothing. Before, each band was reduced to a single point, which could put narrow peaks and dips several dB off compared to REW.
- Fix: Files denser than 1/48 octave are now power-averaged onto the 1/48 octave grid, so no samples are skipped.

### v2.3.0
- Feat: Added **uniPEQ Link**, which edits the EQ live together with the [uniPEQ](https://unipeq.com) app and writes it to the device connected there. It lives inside Hardware EQ, with one connection (USB or linked) at a time. This change allows users to manipulate PEQ with graphs only using Android phone. Configured by the new `UNIPEQ_LINK` section; on by default. See [uniPEQ Link](./features/unipeq-link.mdx) and [UNIPEQ_LINK documentation](./guide-for-admins/customize-page.mdx#unipeq_link).
- Feat: The Equalizer now handles low-pass, high-pass, band-pass, notch and all-pass filters alongside peaking and shelf filters, for EQ profiles and devices that use them. They are drawn on the EQ curve and can be picked as a band's type where the active EQ constraint allows it.
- Feat: Added a one-time volume warning before the first hardware EQ write, preset switch or audio player playback, since a write can pop or jump in level mid-playback. It can be dismissed for good with **Don't show again**.
- Feat: History & Compare now has **History** and **Bookmarks** tabs. Bookmark an EQ to keep it, delete single history entries, and add an entry to the graph as a ghost trace. History also records edits made while another panel is open. See [History & Compare](./features/equalizer.mdx#history-and-compare).
- Feat: A/B comparison in the in-browser player is now loudness-matched, and is disabled for entries that don't fit the active EQ constraint. See [Entries that don't fit the constraint](./features/equalizer.mdx#entries-that-dont-fit-the-constraint).
- Feat: The Equalizer can now target one run of a sample set instead of its average. See [EQ one run of a sample set](./features/equalizer.mdx#eq-one-run-of-a-sample-set).
- Feat: `DOWNLOAD` now offers every run of a sample set alongside its average, and several files download as one `.zip`. See [DOWNLOAD documentation](./guide-for-admins/customize-page.mdx#download).
- Feat: Preference Bound can now offer several bounds, picked from a row at the bottom of the target list. Configured by the new `PREFERENCE_BOUND.BOUND_LIST`, which replaces `BASE_DF_TARGET_FILE` — that key still works. See [Preference Bound](./features/preference-bound.mdx#offering-more-than-one-bound) and [PREFERENCE_BOUND documentation](./guide-for-admins/customize-page.mdx#preference_bound).
- Feat: The Frequency Tutorial strip can now be toggled with the **Freq. Guide** button in the graph toolbar. Added `SHOW_FREQUENCY_TUTORIAL_ON_INITIAL_LOAD` to show it to first-time visitors; hidden by default. See [Frequency Tutorial](./features/frequency-tutorial.mdx).
- Feat: Added a first-visit tour for the Equalizer panel, replayable with the **?** button in its top bar. See [The panel tour](./features/equalizer.mdx#the-panel-tour).
- Feat: The EQ source and AutoEQ target pickers now group their entries.
- Feat: Each graphic EQ band's gain slider now sits in its own row, and the first gain set on an all-flat band list switches the EQ on.
- Fix: The Auto preamp now rounds down onto a connected device's preamp step, so it no longer gives back headroom or pauses Auto-write for review on coarse-grid devices.
- Fix: Importing an Equalizer APO file now reads numbered channels (`Channel: 1`), unnumbered filters, bandwidth (`BW Oct`) and shelf slopes. See [Importing filter files](./features/equalizer.mdx#importing-filter-files).
- Fix: Exporting as Graphic EQ now includes only enabled shared bands. (#85)
- Fix: Picking a hardware EQ profile no longer pads the band list with flat bands at fixed frequencies.
- Fix: A channel picked on the EQ curve now stays picked when the curve rebuilds.
- Fix: The graph inspection toggle now starts in sync with the graph's state.
- Fix (squig-link): The sponsor dialog shows again for a new sponsorship. Dismissal now lasts one day per sponsor and is shared with CrinGraph sites on squig.link.
- Refactor: Faster startup, and Upgraded to SvelteKit 3.
- Localization: Updated Russian and Ukrainian translations, now with plural forms. (by @reallystates)

### v2.2.4
- Feat: Device PEQ is now **Hardware EQ**, rebuilt on [eqcaps](https://github.com/potatosalad775/eqcaps), an open database of what each device's EQ accepts. See [Hardware EQ](./features/device-peq.mdx).
- Feat: Added a **Device EQ** control that switches the device's preset, or bypasses its EQ, the moment you change it.
- Feat: Added **Auto-write changes** for Hardware EQ, which writes each edit to the connected device a moment after you stop editing. Off by default. See [Writing automatically](./features/device-peq.mdx#writing-automatically).
- Feat: The EQ constraint picker is back, now with software and hardware EQ profiles from eqcaps alongside the built-in ones. Constraints cover per-band filter types and frequency, Q and gain ranges and steps, and AutoEQ stays inside them. See [EQ constraints](./features/equalizer.mdx#eq-constraints).
- Feat: Added `EQUALIZER.EQCAPS_URL` to point Hardware EQ and the constraint picker at a mirror of the eqcaps database. See [EQUALIZER documentation](./guide-for-admins/customize-page.mdx#equalizer).
- Feat: Added `variants[].description`, a plain-text note shown under the variant's suffix in the variant picker. Long suffixes now wrap there instead of being cut off. See [Sample Sets](./guide-for-admins/manage-data.mdx#sample-sets).
- Fix: Two sample sets drawn from the same first file no longer overwrite each other when `variants[]` is merged with the phone-level `file` form.

### v2.2.3
- Feat: Added OR operator (//) for search feature.
- Refactor: Improved initial load time of turboEQ WASM.
- Fix: Fixed an issue where sweep signal frequency number in EQ tab's audio player was stuck at 20Hz.

### v2.2.2
- Feat: AutoEQ now runs [turboEQ](https://github.com/potatosalad775/turboEQ), a WebAssembly port of [jaakkopasanen's AutoEq](https://github.com/jaakkopasanen/AutoEq) optimizer. An eight-band run takes a few milliseconds — over a hundred times faster than before. See [AutoEQ Benchmarks](./features/autoeq-benchmarks.mdx).
- Feat: Added an AutoEQ fit mode. **Exact match** (default) fits the full curve up to 20 kHz as the graph shows it; **Treble-safe** follows AutoEq's own approach, smoothing the treble and placing no band above 10 kHz. See [Fit mode](./features/equalizer.mdx#fit-mode).
- Feat: Added an **Auto-apply** switch that re-runs AutoEQ whenever the device curve, target or AutoEQ options change — e.g. while tilting a target in the Target Customizer. Editing the filters by hand, or switching device, target or EQ preset, turns it off. See [Auto-apply](./features/equalizer.mdx#auto-apply).

### v2.2.1
- Refactor: Preference Bound is now aligned by its band center, not the base (DF) target. This change should make graph alignment more intuitive, but may show some differences compared to the previous version.
- Refactor: Adjusted Sample / Channel selector to occupy more width, improving usability on smaller screens.
- Refactor: Implemented few performance optimizations throughout the codebase, resulting in faster load times.

### v2.2.0
- Feat: Device ranks can now be read from a published spreadsheet (a [squigRanking](https://potatosalad775.github.io/squigRanking/docs) sheet, or any CSV) instead of `phone_book.json`, so editing the sheet updates the tool with no redeploy. Ranks with a grade scale render as colored badges. Configured by the new `RANKING` section, which also replaces `RANKING_URL` — that key still works. See [RANKING documentation](./guide-for-admins/customize-page.mdx#ranking).

### v2.1.9

- Feat: Added per-channel equalizer features, allowing users to apply different EQ settings to the left and right channels independently.
- Feat: Introduced a new comma-separated search feature in the device selector, enabling users to search for multiple devices at once. This could be useful for finding databases that contain all the devices you are interested in comparing. 

### v2.1.8

- Feat: Added an "Average" option to combine all visible measurements into a single averaged curve.
- Feat: The site selector can now switch between any deployment listed in the shared site index, not just squig.link-hosted ones.
- Feat: The Equalizer now turns itself on automatically when you import a filter file, run AutoEQ, pull a device's PEQ, or add your first filter band.
- Feat: Running AutoEQ on an empty filter list now defaults to eight bands instead of one.
- Refactor: Selected devices are now pinned to the top of the device list.
- Refactor: Exported EQ filter files now include the device/target model name.
- Fix: The EQ sweep tone now correctly spans your selected listening range instead of collapsing to one edge.

### v2.1.7

- Feat: Phone entries can now carry a rich `description` (a small inline HTML subset — links, emphasis, etc.) and a `links[]` array of operator-defined links shown alongside the built-in Review / Shop links. See [Rich Descriptions](./guide-for-admins/manage-data.mdx#rich-descriptions) and [Custom Links](./guide-for-admins/manage-data.mdx#custom-links).
- Fix: `variants[]` now composes with the phone-level `file` / `suffix` / `prefix` / `samples` / `hptfs` form instead of discarding it, so a database can use Sample Sets without losing CrinGraph compatibility. See [Sample Sets](./guide-for-admins/manage-data.mdx#sample-sets).

### v2.1.6

- Feat: Unified multi-sample and HpTF measurements into one **Sample Set** concept. A variant measured more than once can now be drawn as an averaged curve, per-run curves, a shaded min/max deviation band, or any combination — including "averaged line with a variance band", which neither old form could express. Declare it per variant with the new `variants[]` schema. See [Sample Sets documentation](./guide-for-admins/manage-data.mdx#sample-sets).
- Feat: New `SAMPLES` config section (`DEFAULT_COUNT`, `DEFAULT_DISPLAY`, `FILL_OPACITY`), replacing `MULTI_SAMPLE` and `HPTF`. A site-wide default run count means a uniformly multi-sampled database needs no per-entry setting. See [SAMPLES documentation](./guide-for-admins/customize-page.mdx#samples).
- Feat: An individual sample curve now has its own L, R and AVG toggles.
- Feat: Added a new `DOWNLOAD` option to the `config.js` that allows users to export measurement curves. Disabled by default. See more at [DOWNLOAD documentation](./guide-for-admins/customize-page.mdx#download).
- Fix: The on-graph label now updates as individual runs are toggled, and the hover readout reports runs from every kind of sample set.
- Fix: The averaged curve of a multi-sample device can now be hidden, and individual runs keep their true spread at the normalization frequency instead of being flattened onto it.
- Deprecated: The modernGraphTool-specific `hptfs[]` key and the `MULTI_SAMPLE` / `HPTF` config sections still load, but will be removed in a future release. Convert your files by importing and re-exporting them in the [phone_book.json Editor](/phone-book-editor) and the [Config Editor](/config-generator). See [Deprecated: `hptfs[]`](./guide-for-admins/manage-data.mdx#deprecated-hptfs).

### v2.1.5

- Feat: Reworked the Equalizer with the new sine sweep audio source, a History & Compare panel with A/B mode switching, and full undo/redo for filter edits.
- Feat: Cross-Site Search now queries the GraphAggregator index, replacing the per-site squig.link crawl for faster and more reliable results across measurement databases.
- Localization: Added Czech language support. (by @adam664)
- Fix: Fixed numerous EQ issues, including bypass loudness matching, the `\` momentary bypass key, and more.
- Fix: Fixed baseline graph rendering inconsistencies, and Preference Bound issue with mobile devices.
- Fix: Fixed several data-sync edge cases around undo/redo, variant removal, and target duplication.

### v2.1.4

- Localization: Added new translations for Russian and Ukrainian languages (by @reallystates)
- Fix: Added tiny buffer MenuCarousel buttons to prevent unintended ellipsis via sub-pixel rounding

### v2.1.3

- Refactor: 'Upload FR' button now automatically handles L/R channel files based on its name.
- Refactor: MenuCarousel buttons now adjust its width based on the inner text length, preventing overflow issues with longer translations.
- Fix: Fixed an issue with L/R channel position mismatch

### v2.1.2

- Fix: Fixed an issue where color randomizer was not working properly.
- Fix: Fixed an issue where Preference Bound was not properly following y-axis position adjustment via graph handle.
- Fix: Normalization now shifts a device's left and right channels by the same amount, so the displayed L/R gap reflects the true channel imbalance instead of being flattened at the normalization point.

### v2.1.1

- Feat: Added a new "CURVE_COLOR_PALETTE" field in the `config.js` that allows users to customize the color palette used for device curves. See more at [TRACE_STYLING documentation](./guide-for-admins/customize-page.mdx#trace_styling).
- Feat: Added a new "PANEL_POSITION" field in the `config.js` that allows users to customize the position of the menu panel on the desktop interface. See more at [INTERFACE documentation](./guide-for-admins/customize-page.mdx#interface).
- Refactor: Updated audio player to keep the same instance across navigations, allowing it to maintain playback state and position when switching between various panels.
- Change: Menu panel is now positioned on the left side of the desktop interface by default, following common UI conventions from CrinGraph.
- Change: Added a toast notification that is shown when a new version of modernGraphTool is loaded.
- Refactor (squig-link): Improved cross-site search performance.

### v2.1.0

- Feat: Added a new "RANKING_URL" field in the `config.js` that changes the ranking indicator in the device selector to link to a custom URL. See more at [RANKING_URL documentation](./guide-for-admins/customize-page.mdx#ranking_url)
- Fix: Fixed an issue where y-axis scale button was not properly initialized with configured default value on page load.
- Fix: Fixed an issue where entire devices went missing when single entry in the phone book had an invalid format, instead of just that entry being skipped.

### v2.0.9

- Fix: Fixed multiple issue with baseline graph rendering, including incorrect baseline display when using certain normalization options and misalignment of baseline elements in some cases.

### v2.0.8

- Fix: Screenshots are now independent of the current theme, ensuring consistent appearance regardless of light/dark mode settings.

### v2.0.7

- Feat: Added a plus button in variant selector to quickly add a new variant of the identical device.
- Feat: EQ and AutoEQ entries are now sorted by types and labels.
- Feat: Added auto-select for EQ and AutoEQ when only one phone and one target are selected.

### v2.0.6

- Feat: Added new EQ settings component with normalization linking and AutoEQ persistence options
- Feat: Added an option to lock the EQ curve to the original graph, keeping its position relative to the original measurements regardless of normalization settings
- Feat: Added an option to remember AutoEQ input values, with choices for current tab only or saving to the browser for all sessions
- Refactor: Updated EQ panel layout to split elements for better organization in wide viewports

### v2.0.5

- Feat: Added devicePEQ info dialog with list of supported devices and instructions
- Refactor: Replaced color scheme for Switch component for better contrast and accessibility
- Refactor: Normalizer input now uses `oninput` event for real-time updates on every keystroke
- Fix: Fixed an issue where HpTF deviation fill could be misaligned in certain normalization options
- Fix: Prevented variant selector from escaping screen
- Fix: Added missing hover effect on several interactive elements

### v2.0.4

- Refactor: Replaced singular `hptf` phone_book field with `hptfs` array. Each hptfs entry becomes its own independent variant
- Refactor: Multi-sample variants now fall back to unnumbered L.txt/R.txt when L1.txt/R1.txt don't exist.
- Refactor: Dropped translation for target adjustment label, as it's user-defined value, not system parameter.
- Fix: HpTF deviation fill now uses the combined L+R envelope when AVG is displayed
- Fix: Variant selector no longer hides the chevron when dispSuffix is empty
- Fix: \_getSuffix returning "0" for explicit empty-string suffix entries

### v2.0.3

- Feat: Added target adjustment label to the graph
- Feat: Added version info in the misc panel
- Fix: Target Customizer not normalizing target name correctly, causing some targets to be missing from the list
- Fix: Target selector's horizontal scrollbar not showing up properly when there are many targets

### v2.0.2

- Fix: Hardcoded target path in Preference Bound
- Fix: Remember user language selection
- Fix: Slow version update from jsDelivr - use GitHub instead

### v2.0.1

- Fix: Web Worker based AutoEQ not working in CDN build

### v2.0.0

- Initial Release for v2