needs to be before the final release :
    - done: the role is hidden after 6 s (hold the button to peek), the meet button and the vote system exist
    - done: the imposter's kill countdown is hidden too (only visible while holding the peek button), and "You killed X" clears after 5 s
    - done: the host sets the room of each mission QR code (host page, "Mission locations")
    - set the first emergency meeting wait back to 180 s (MEETING_FIRST_WAIT_MS in src/meeting.js, 5 s for testing now)
    - check the vote table, result screen, role hiding, kill countdown peek and the host's mission locations panel on real phones
    - set the real room of each mission, then run npm run missions-qr and npm run badges and print them
