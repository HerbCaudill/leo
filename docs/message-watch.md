# Message watcher

The watcher passes new WhatsApp messages from chosen chats to a T3 thread, so an agent can act on what they say. Herb asked for it on December 24, 2026, to follow his mother's family history messages, and stopped that watch on December 27, 2026. No chat is watched now. It uses no model: it wakes a thread only when there's something new.

The `Leo message watch` task in Windows Task Scheduler runs `scripts/message-watch/run.ts` on the mini every 10 minutes, through `scripts/windows/runBriefingJob.ps1 -Job message-watch`. It runs only while Herb's account is signed in to the mini.

## What it does

Each look reads the last 14 days of each watched chat from WhatsApp Desktop's database on the Mac, over SSH. Reading there marks nothing as read. It never sends anything on WhatsApp.

It delivers once the chat has been quiet for 10 minutes, or an hour after the first new message. Herb's own messages wait until the other person writes, and then go along for context. A delivery is a private folder with `messages.md` and the attachments, and a message to the thread that points to it.

If the Mac is asleep, the messages wait until it wakes. If T3 stalls, the next look tries again, because a delivery is recorded only after it's sent. Both cases are in the log.

## Watching a chat

`~/.local/state/leo/message-watch/watches.json` lists the chats. It names private chats, so it stays out of the repository. Each watch has:

- `chat`: the chat's exact name in WhatsApp;
- `threadId`: the thread to wake;
- `folder`: the private folder for deliveries;
- `purpose`: what the thread should do with the messages, and what it mustn't.

Add a chat only when Herb asks for it. For a new watch, put the IDs of messages already handled in `delivered.json`, or it delivers the last 14 days. To stop a watch, remove its entry.

## Checking on it

- `node scripts/message-watch/run.ts --check` prints how many messages it would deliver, and sends nothing.
- `~/.local/state/leo/message-watch.log` has deliveries and failures. A look that finds nothing new writes nothing, so check the task's last run time to see that it's working.
