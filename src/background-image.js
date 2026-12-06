/* Decode supported image formats in Chromium, then retain one bounded bitmap. */
async function prepareBackgroundImage(source) {
  const image = new Image();
  const temporaryUrl = source instanceof Blob ? URL.createObjectURL(source) : null;
  const canvas = document.createElement('canvas');
  try {
    image.src = temporaryUrl || source;
    await image.decode();
    const scale = Math.min(1, 2048 / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('Could not prepare this image.');
    return await blob.arrayBuffer();
  } catch (error) {
    throw new Error('Could not open this image. Try PNG, JPEG, WebP, GIF, AVIF, BMP, SVG, or ICO.');
  } finally {
    image.removeAttribute('src');
    if (temporaryUrl) URL.revokeObjectURL(temporaryUrl);
    canvas.width = canvas.height = 0;
  }
}
