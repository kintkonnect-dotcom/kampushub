# KAMPUSHUB Media, Storage, and Streaming

## Implemented storage foundations

### Listing images

Migration 0003 defines a public-read `listing-images` bucket with a 5 MiB limit and JPEG, PNG, and WebP MIME types. Authenticated uploads are scoped to a first path segment matching the user's ID; owners can delete their own files. Public-read is intentional for product listing media and must not be reused for private documents.

### Chat attachments

Migration 0004 defines a private `chat-attachments` bucket with a 10 MiB limit. Allowed types include PDF, plain text, CSV, JPEG, PNG, WebP, DOC, and DOCX. Storage policies restrict reads and uploads to conversation participants.

Schema includes product/service/property image URL records. Actual upload flows and deployed bucket policies require environment-level testing.

## Not confirmed

- Profile avatar/cover upload workflow and a dedicated private/public bucket policy.
- Multi-image gallery management beyond listing image records.
- Reels, stories, short-form video, audio messages, or video uploads.
- Live audio/video transport, recording, broadcast, or streaming provider.
- End-to-end encryption for stored attachments or media.
- Media moderation, malware scanning, retention/deletion workflow, transcoding, CDN, or signed playback.

Migration 0004 creates `call_sessions` and `call_participants` plus message metadata for call events. These are session/member records only; they do not supply WebRTC signaling, a media server, recording, or a streaming service.

## Product decision still required

No Claude live-ad/streaming response or provider decision was found in the repository or available context. Do not invent its conclusions. Before implementation, the product owner must specify:

- Media formats, duration/size limits, live versus recorded scope, audience and moderation model.
- Provider and hosting/data-region requirements, expected scale, cost ceiling, and access controls.
- Retention, takedown, consent, reporting, and rights-management requirements.
- Whether any “live ad” is a native live broadcast, embedded provider content, or ordinary sponsored listing.

## Safe implementation sequence

1. Approve a written product decision and threat/privacy review.
2. Select an appropriate provider and define secret/public configuration boundaries.
3. Specify authorization, upload validation, storage policies, moderation, quotas, deletion, and lifecycle states.
4. Implement one narrow user journey and test unauthorized access, upload constraints, and deletion.
5. Do not present call metadata or a static video link as a working live-streaming feature.
