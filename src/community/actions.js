// The single source for the actions this game offers the hall. The catalog
// in community/hd.json repeats this list behind the SDK showcase panel;
// tools/check-community-actions.mjs fails the check when they drift.
export const actions = [
    { id: 'solo', surface: 'game' },
    { id: 'raid', surface: 'game' },
    { id: 'online', surface: 'game', party: true },
];
