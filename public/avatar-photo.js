export async function prepareProfilePhoto(file) {
  const size = 256;
  const image = new Image();
  const url = URL.createObjectURL(file);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  try {
    image.src = url;
    await image.decode();
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    canvas
      .getContext('2d')
      .drawImage(
        image,
        (image.naturalWidth - side) / 2,
        (image.naturalHeight - side) / 2,
        side,
        side,
        0,
        0,
        size,
        size,
      );
  } finally {
    URL.revokeObjectURL(url);
  }
  return canvas.toDataURL('image/png').split(',')[1];
}
