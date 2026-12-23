// Digits enter from the cents column; keep the decimal point fixed.
export function enableCentsInput(input) {
  let digits = '0';
  const display = () => {
    const padded = digits.padStart(3, '0');
    input.value = `${padded.slice(0, -2)}.${padded.slice(-2)}`;
    input.setSelectionRange(input.value.length, input.value.length);
  };
  const setDigits = (value) => {
    const next = value.replace(/^0+/, '') || '0';
    if (next.length > 14) {
      input.setCustomValidity('金額太大，請重新輸入。');
      display();
      return;
    }
    digits = next;
    input.setCustomValidity('');
    display();
  };
  input.addEventListener('beforeinput', (event) => {
    if (!event.cancelable || event.isComposing) return;
    const selectedAll = input.selectionStart === 0 && input.selectionEnd === input.value.length;
    if (event.inputType.startsWith('delete')) {
      event.preventDefault();
      setDigits(selectedAll ? '0' : digits.slice(0, -1));
    } else if (event.inputType.startsWith('insert') && event.data != null) {
      event.preventDefault();
      if (/^\d+$/.test(event.data)) setDigits((selectedAll ? '' : digits) + event.data);
    }
  });
  input.addEventListener('paste', (event) => {
    if (!event.clipboardData) return;
    event.preventDefault();
    const text = event.clipboardData
      .getData('text')
      .trim()
      .replace(/^\$\s*/, '');
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)?(?:\.\d{1,2})?$/.test(text) || !/\d/.test(text)) {
      input.setCustomValidity('請貼上有效金額（最多兩位小數）。');
      return;
    }
    const [whole, fraction] = text.replaceAll(',', '').split('.');
    setDigits(fraction === undefined ? whole : (whole || '0') + fraction.padEnd(2, '0'));
  });
  input.addEventListener('input', () => {
    const raw = input.value;
    if (/^[\d.]*$/.test(raw)) setDigits(raw.replaceAll('.', ''));
    else {
      input.setCustomValidity('請只輸入數字。');
      display();
    }
  });
  const reset = () => setDigits('0');
  reset();
  return { reset };
}
