/** Where a stop's pictures and sound are. A steward looking at a tour gets the copy a visitor gets. */
export const pictureUrl = (id: string) => `/file/${id}/picture?size=web`;
export const soundUrl = (id: string) => `/file/${id}/recording?copy=1`;
export const thumbUrl = (id: string) => `/file/${id}/thumb`;
