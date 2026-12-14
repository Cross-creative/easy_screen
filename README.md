# Easy Screen

Easy Screen is a free web application for sharing screens and cameras with other people, without requiring accounts, installations, or your own server. It works directly in the browser and uses a peer-to-peer (P2P) connection through WebRTC.
1. How It Works
The user creates a room and receives a 6-character code and a link. Other people can join using the code or link. Sharing can be public or private, with the host approving each participant.

In Create room (BETA) mode, multiple participants can share their screens and cameras. Rooms support up to 16 viewers.
2. Main Features
- Screen sharing with optional audio.
- Camera sharing without a microphone.
- Chat between participants.
- Permission management, muting, kicking participants, and deleting messages.
- Automatic reconnection and host handover.
- Grid view, Picture-in-Picture, and fullscreen mode.
- Light and dark themes, with Portuguese and English language support.
- Notifications and connection alerts.
- Quality settings that can be adjusted during streaming.
3. Performance
The system offers several quality levels:
- Screen: 480p up to QHD (1440p).
- Camera: 360p up to 720p, with 30 or 60 FPS options.
It also includes:
- Automatic quality reduction when connection or processing problems occur.
- Gradual quality recovery.
- Quality limits based on the number of viewers.
- Estimated upload usage.
Each viewer receives a separate copy of the stream. Therefore, the more participants there are, the more upload bandwidth the host needs.
4. Security and Privacy
- No accounts, cookies, or analytics tools.
- Streams do not pass through the PeerJS server and are not stored there.
- Settings and nicknames are stored locally in the browser.
- Participants can see one another's IP addresses because of the P2P connection.
- Chat messages remain only in the browsers' memory.
- Reporting tools are available, with the option to attach recent screen captures.
5. Limitations
- Screen sharing works only on computers.
- Phones can watch streams and share their cameras, but cannot share their screens.
- Quality depends on the internet connection and hardware.
- Performance is best suited to small groups, approximately 3 to 6 people at high quality.
- The service depends on the public PeerJS server.
- Some restrictive networks may prevent connections.
- Multi-sharing is still in beta.
6. Distribution and License
The application runs as a single HTML file and can be published using GitHub Pages or Netlify.

Hosting your own copy requires prior written permission from the author. The source code is public for reference only. Modification, redistribution, or reuse also require permission.
Summary
Easy Screen is a tool for sharing screens and cameras directly between browsers, with rooms, chat, moderation, and automatic quality management. Its main advantage is that it works without accounts or installations while keeping streams decentralized.
