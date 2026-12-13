function snapshotFilename(at) {
  const date = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date(at))
  return 'Model-Atlas-' + date + '.html'
}
if (typeof module !== 'undefined') module.exports = snapshotFilename
