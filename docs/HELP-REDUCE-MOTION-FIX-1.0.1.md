# Help pages: Reduce Motion fix (1.0.1)

The help pages said Reduce Motion is a switch in the game, separate from the iOS setting. That is false. The game has no switch for Reduce Motion. It follows the phone setting (`prefers-reduced-motion`). When that setting is on, the game turns fades off. The Settings screen shows only the note `Reduce Motion is on. Fades are off.`

Calm play facts are kept: the game has `Calm play` and its own calm rows (`Softer effects`, `No moving background`, `Steady field`, and others).

| File and line | Old sentence | New sentence | Why |
|---|---|---|---|
| `public/help/calm-settings.html:68-70` | `Reduce Motion is the game's own switch.` / `It is separate from the iOS setting.` / `The game moves less on screen.` | `Reduce Motion follows the phone's own setting.` / `If the phone setting is on, the game turns fades off.` / `The game has no separate switch for it.` | There is no in-game switch. The game follows the phone setting and turns fades off. |
| `public/help/zh/calm-settings.html:68-70` | `减少动态效果是游戏自己的开关。` / `和 iOS 的设置是两个开关。` / `打开后，画面动得更少。` | `减少动态效果跟随手机自己的设置。` / `如果手机设置已开启，游戏会关闭淡入淡出。` / `游戏没有单独的开关。` | Same fix in Chinese. |
| `public/help/daily-practice.html:71` | `Reduce Motion is also in the settings. Reduce Motion is the game's own switch. It is separate from the iOS setting.` | `Reduce Motion follows the phone's own setting. If the phone setting is on, the game turns fades off. The game has no separate switch for it.` | Reduce Motion is not in the game settings. |
| `public/help/zh/daily-practice.html:86` | `设置里也有减少动态效果。减少动态效果是游戏自己的开关，和 iOS 的设置是两个开关。` | `减少动态效果跟随手机自己的设置。如果手机设置已开启，游戏会关闭淡入淡出。游戏没有单独的开关。` | Same fix in Chinese. |
| `public/help/faq.html:80` | `Reduce Motion is a separate switch.` | `Reduce Motion follows the phone's own setting. If the phone setting is on, the game turns fades off. The game has no separate switch for it.` | There is no separate switch. |
| `public/help/zh/faq.html:76` | `还可以打开减少动态效果，调整字号和更高对比度。……减少动态效果是单独的开关。` | `还可以调整字号和更高对比度。……减少动态效果跟随手机自己的设置。如果手机设置已开启，游戏会关闭淡入淡出。游戏没有单独的开关。` | You cannot turn Reduce Motion on in the game. |
| `public/help/text-size.html:72` | `Large animations are controlled by the game's Reduce Motion switch in Settings. It is separate from the device setting.` | `Reduce Motion follows the phone's own setting. If the phone setting is on, the game turns fades off. The game has no separate switch for it.` | There is no switch in Settings. It follows the phone setting. |
| `public/help/zh/text-size.html:64` | `游戏里的大动画由设置里的减少动态效果开关控制，和设备的设置是两个开关。` | `减少动态效果跟随手机自己的设置。如果手机设置已开启，游戏会关闭淡入淡出。游戏没有单独的开关。` | Same fix in Chinese. |
| `public/help/troubleshooting.html:92` | `Reduce Motion is the game's own switch. It is separate from the iOS setting.` | `Reduce Motion follows the phone's own setting. If the phone setting is on, the game turns fades off. The game has no separate switch for it.` | Same false claim. |
| `public/help/zh/troubleshooting.html:98` | `减少动态效果是游戏自己的开关，和 iOS 的设置是两个开关。` | `减少动态效果跟随手机自己的设置。如果手机设置已开启，游戏会关闭淡入淡出。游戏没有单独的开关。` | Same fix in Chinese. |
| `public/help/whats-new-1-0-1.html:67` | `Calm play and Reduce Motion are in Settings. Calm play makes the game calmer to play. Reduce Motion makes the screen move less. Reduce Motion is the game's own switch, separate from the iOS setting.` | `Calm play is in Settings. Calm play makes the game calmer to play. Reduce Motion follows the phone's own setting. If the phone setting is on, the game turns fades off. The game has no separate switch for it.` | Calm play is in Settings. Reduce Motion is not. |
| `public/help/zh/whats-new-1-0-1.html:67` | `设置里有平静模式和减少动态效果。……减少动态效果是游戏自己的开关，和 iOS 的设置分开。` | `设置里有平静模式。……减少动态效果跟随手机自己的设置。如果手机设置已开启，游戏会关闭淡入淡出。游戏没有单独的开关。` | Same fix in Chinese. |
| `public/help/wont-load.html:85` | `Reduce Motion is the game's own switch, separate from the iOS setting.` | `Reduce Motion follows the phone's own setting. If the phone setting is on, the game turns fades off. The game has no separate switch for it.` | Same false claim. |
| `public/help/zh/wont-load.html:74` | `减少动态效果是游戏自己的开关，和 iOS 的设置是两个开关。` | `减少动态效果跟随手机自己的设置。如果手机设置已开启，游戏会关闭淡入淡出。游戏没有单独的开关。` | Same fix in Chinese. |
| `public/help/support-replies.html:87` | `Please also tell us if Calm play or Reduce Motion is on in the game settings.` | `Please also tell us if Calm play is on in the game settings, and if Reduce Motion is on in the phone settings.` | Calm play is in the game settings. Reduce Motion is in the phone settings. |
| `public/help/support-replies.html:128` | `If the problem is about how things look, also tell us if text size, Calm play, or Reduce Motion is on in settings.` | `If the problem is about how things look, also tell us if text size or Calm play is on in the game settings, or if Reduce Motion is on in the phone settings.` | Same split: game settings and phone settings. |
| `public/help/zh/support-replies.html:87` | `设置里有没有开平静模式和减少动态效果，也请一起告诉我。` | `游戏设置里有没有开平静模式，手机设置里有没有开减少动态效果，也请一起告诉我。` | Same split in Chinese. |
| `public/help/zh/support-replies.html:128` | `如果是显示问题，也说说设置里的字号、平静模式和减少动态效果有没有开。` | `如果是显示问题，也说说游戏设置里的字号和平静模式有没有开，手机设置里的减少动态效果有没有开。` | Same split in Chinese. |
| `public/help/one-minute.html:66` | `Settings: Calm play and Reduce Motion.` | `Settings: Calm play. Reduce Motion follows the phone setting.` | Reduce Motion is not a game setting. |
| `public/help/zh/one-minute.html:61` | `5 设置里开平静模式和减少动态效果。` | `5 设置里开平静模式。减少动态效果跟随手机设置。` | Same fix in Chinese. |
| `public/help/starting-page.html:89` | `Settings has Calm play and Reduce Motion.` | `Settings has Calm play. Reduce Motion follows the phone setting.` | Reduce Motion is not a game setting. |
| `public/help/zh/starting-page.html:89` | `设置里有平静模式和减少动态效果。` | `设置里有平静模式。减少动态效果跟随手机设置。` | Same fix in Chinese. |
| `store/listing.md:41` | `Adjust ball speed, controls, sound, music, haptics, screen shake and Reduce Motion.` | `Adjust drag sensitivity, sound effects, music, mute, spoken end summary, Calm play, text size and higher contrast. Reduce Motion follows the phone setting.` | The store listing also said a player can adjust Reduce Motion in the game. The settings screen has no rows for ball speed, controls, haptics or screen shake, so the sentence now names only real rows. |

Guard test: `tests/help-reduce-motion.test.ts`. It fails if a help page calls Reduce Motion an in-game switch, says it is separate from the phone setting, or places it in the game settings.
