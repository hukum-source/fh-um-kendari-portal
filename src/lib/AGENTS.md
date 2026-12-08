# Profile photos

- Profile uploads use revocable local previews and normalize known legacy portal photo URLs to configured public storage; private photo paths retain authenticated reads. Why: new selections render immediately without exposing private images or reusing stale preview hosts.

- Identity changes immediately unmount account views, cancel and clear query caches, clear router preloads, and await fresh loaders before remounting a user-keyed subtree; token refreshes do not invalidate routes. Why: account switching must never briefly reuse another user's data.

- Dashboard loaders depend only on the selected menu and fetch that section's data; menus use existing role capabilities, not fetched-list availability, and large module views load lazily. Why: unopened modules must not delay navigation or disappear when their data is not loaded.
- Home reuses its parent's portal settings and prioritizes the first slider image; below-fold media loads lazily. Why: avoid duplicate public reads and competing initial image downloads.

- Service-form processing notices read only authorized boolean metadata from current result settings; native active-letter forms reuse workspace availability. Why: reflect actual issuance without exposing templates or changing submission rules.

- HTML print branding uses native page-margin boxes, outside data tables; manual address/contact render in the footer. Why: fixed image descendants fragmented into the body in Chromium, while margin boxes repeat independently in either orientation.
- Hero captions occupy overlapping grid cells sized by the tallest slide. Why: image dimensions and text length must not shift subsequent sections.

- Registered student letters use the authenticated caller client for reads. Why: Tendik registry access must not bypass owner/admin policies.
- Scholar credentials use encrypted runtime secrets only, without file fallbacks or the exposed legacy alias. Why: avoid reuse of source credentials.

- Account, lecturer and linked tendik photos synchronize through photo-only database triggers; never synchronize publication or review fields. Why: one photo per account without bypassing review.
- Shared ProfilePhoto renders private lecturer uploads through authenticated downloads; public directories expose them only through publication-checked photo routes. Why: synchronization must not make drafts public.
