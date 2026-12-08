# Profile photos

- Print branding uses fixed positions inside the existing top/bottom page margins, outside data tables; manual address/contact render in the footer. Why: repeat branding without consuming or overlapping body space in either orientation.

- Registered student letters use the authenticated caller client for reads. Why: Tendik registry access must not bypass owner/admin policies.
- Scholar credentials use encrypted runtime secrets only, without file fallbacks or the exposed legacy alias. Why: avoid reuse of source credentials.

- Account, lecturer and linked tendik photos synchronize through photo-only database triggers; never synchronize publication or review fields. Why: one photo per account without bypassing review.
- Shared ProfilePhoto renders private lecturer uploads through authenticated downloads; public directories expose them only through publication-checked photo routes. Why: synchronization must not make drafts public.
