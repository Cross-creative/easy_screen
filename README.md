# Easy Screen

Easy Screen is a free web application for sharing screens and cameras with other people, without requiring accounts, installations, or your own server. It works directly in the browser and uses a peer-to-peer (P2P) connection through WebRTC. A Windows desktop app is also available for people who want extra features when sharing.
1. How It Works
The user creates a room and receives a 6-character code and a link. Other people can join using the code or link, in the browser or in the desktop app. Sharing can be public or private, with the host approving each participant.
In Create room (BETA) mode, multiple participants can share their screens and cameras. Rooms support up to 16 viewers.
2. Main Features
• Screen sharing with optional audio.
• Camera sharing without a microphone.
• Chat between participants, with GIF support.
• Watching YouTube videos together in the room.
• Permission management, muting, kicking participants, and deleting messages.
• Automatic reconnection and host handover.
• Black-screen detection with a one-click Reconnect button for viewers.
• Grid view, Picture-in-Picture, and fullscreen mode.
• Light and dark themes, with Portuguese and English language support (the language selector sits next to the settings button).
• Notifications and connection alerts.
• Quality settings that can be adjusted during streaming.
3. Performance
The system offers several quality levels:
• Screen: 480p up to 4K, with 5 to 60 FPS.
• Camera: 360p up to 720p, with 30 or 60 FPS options.
A Performance mode setting (saved between visits) lets each person choose how much the app asks of their computer:
• Normal: full quality, animations, and screen history for reports.
• Light: caps screen quality at 1080p and 30 FPS, turns off the ambient glow and animations, pauses GIFs until clicked, and checks less often.
• Minimal: caps screen quality at 720p and 24 FPS, lowers the bitrate, hides the host's own preview, and turns off screen history for reports (the report window warns about it).
It also includes:
• Automatic quality reduction when connection or processing problems occur.
• Gradual quality recovery.
• Quality limits based on the number of viewers.
• Estimated upload usage.
Each viewer receives a separate copy of the stream. Therefore, the more participants there are, the more upload bandwidth the host needs.
4. Desktop App (Windows)
The desktop app runs the same site and adds features the browser cannot offer:
• Its own window picker, including minimized windows.
• Audio from only the program of the shared window, or all PC sound except the app's own (per-window audio needs Windows 11).
• Global keyboard shortcuts (mute, end room, open the app) that can be turned off in Settings.
• System tray icon, start with Windows, and site updates without reinstalling.
• Texts adapted to the app and available in Portuguese and English.
The room link still opens in any browser, so viewers do not need to install anything.
5. Security and Privacy
• No accounts, cookies, or analytics tools.
• Streams do not pass through the PeerJS server and are not stored there.
• Settings and nicknames are stored locally in the browser (or in the desktop app).
• Participants can see one another's IP addresses because of the P2P connection.
• Chat messages remain only in the browsers' memory.
• Reporting tools are available. A report can include the latest chat messages and a GIF (or prints) of the last 30 seconds of the reported person's screen. That history is kept only in memory, is never sent on its own, and goes out only if the reporter chooses to attach it.
• Reports are read only by the site owner, in a private admin panel protected by a Google sign-in and database rules. Moderation can mute, block screen sharing, camera or YouTube, or ban an identifier for a set time.
6. Limitations
• Screen sharing works only on computers.
• Phones can watch streams and share their cameras, but cannot share their screens.
• Quality depends on the internet connection and hardware.
• Performance is best suited to small groups, approximately 3 to 6 people at high quality.
• The service depends on the public PeerJS server.
• Some restrictive networks may prevent connections.
• Multi-sharing is still in beta.
• The desktop app is Windows-only for now, and windows running as administrator cannot be restored from the picker.
7. Distribution and License
The web application is published with GitHub Pages. The desktop app is distributed as a Windows installer.
Hosting your own copy requires prior written permission from the author. The source code is public for reference only. Modification, redistribution, or reuse also require permission.
Summary
Easy Screen is a tool for sharing screens and cameras directly between computers, with rooms, chat, moderation, and automatic quality management. Its main advantage is that it works without accounts or installations, while the optional desktop app adds per-window audio, shortcuts, and lighter performance modes. Streams stay decentralize
