function plainDate(value) {
  if (value == null) return null;
  if (typeof value === 'string') return value;
  if (value instanceof Date) return value.toISOString();
  if (value.$date) return String(value.$date);
  return String(value);
}

function projectPersistence(document) {
  if (!document) return null;
  const players = document.players || {};
  const objects = Array.isArray(document.objects) ? document.objects : [];
  const typeCounts = {};
  const positions = {};
  for (const item of objects) {
    if (!item || typeof item !== 'object') continue;
    const type = String(item.type);
    typeCounts[type] = (typeCounts[type] || 0) + 1;
    if (type !== 'Box_NATO_Ammo_F') positions[type] = item.position;
  }
  const markers = Array.isArray(document.markers) ? document.markers : [];
  const projected = {};
  for (const [uid, state] of Object.entries(players)) {
    projected[uid] = {
      position: state && state.position,
      animation: state && state.animation,
      vehicleState: state && state.vehicleState,
    };
  }
  return {
    key: document.key,
    objectCount: objects.length,
    typeCounts,
    positions,
    markerTexts: markers.filter(marker => marker && typeof marker === 'object').map(marker => marker.text),
    players: projected,
    savedAt: plainDate(document.savedAt),
  };
}

module.exports = { projectPersistence, plainDate };
