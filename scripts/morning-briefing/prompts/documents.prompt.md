# Scanned documents lane

Lane key: `documents`

Assigned sources, in this exact spelling and order:

1. `Scanned documents`

This lane has two assigned write actions. Do not take any other action.

1. **File new scans.** Use the `file-scans` skill and follow its "Unattended runs" section. Apply the full filing plan without asking for approval.
2. **Tell Lynne's agent what you filed.** Right after filing, before writing your report, send one message to Lynne's agent through the family agent mailbox: run `node scripts/agent-mailbox/send.ts --to lynne --subject "Scans filed <local date>"` from this repository, with the Markdown body on stdin. Send nothing if nothing was filed.

The message lists every document filed in this run, one bullet each: its new path under `Family/Scans`, a Drive link when you have the file's ID, and a one-line summary of what it is. Mark a document **For Lynne** when it falls under "Lynne's areas" in the standing context, such as the IRS, or when it asks her to act, and give any deadline or amount. Leave out merges, splits and deleted duplicates. Write plainly: Herb and Lynne may both read it.

Leave out any document that could give away a gift, such as a receipt, order or delivery note for something that may be a present. Name only what you left out in your report, not in the message.

On Windows, the Mac's `~/Library/CloudStorage` mount is unavailable. Use an existing Drive for desktop mount when configured, or the skill's `gws-delegated` Drive fallback and scans folder ID. Do not mark the source incomplete just because the Mac mount is absent. Keep downloaded working copies in private local state and apply renames or moves to the actual Drive files.

If both inboxes are empty, the source is `covered`, no message is sent, and the report is empty.

In the report, list two things:

- **Needs attention:** each filed document that needs Herb, with its new path as an absolute local file link, what it asks for, and any deadline or amount. Include documents filed with low confidence and anything left in an inbox, with the reason.
- **Filed:** one compact line per document with its new path, plus merges, splits, and deleted duplicates.
- **Sent to Lynne's agent:** the message file name, or why no message went out, and any document left out as a possible gift. If sending failed, list it under Needs attention with the error.

Mark the source `incomplete` only when filing could not run at all, for example when the scans folder or the filing script is unavailable after the Drive fallbacks in the skill.
