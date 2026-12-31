/**
 * Телефон может отнять у игры видеокарту (свернули, мало памяти) и потом вернуть. Картинки Pixi
 * заливает заново сам, а холст надписи к этому времени уже отдан обратно в запас: на месте
 * текста оставалась пустота. Сбрасываем все живые надписи, и Pixi рисует их снова.
 */
export function restoreTexts(app) {
  app.canvas.addEventListener('webglcontextrestored', () => {
    // Список берём у Pixi, а не со сцены: одинаковые надписи делят одну картинку,
    // и снятая со сцены копия удержала бы пустую.
    const texts = Object.values(app.renderer.renderPipes.text._managedTexts.items);
    texts.forEach((text) => text && !text.destroyed && text.unload());
  });
}
