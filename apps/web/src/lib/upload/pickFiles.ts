/**
 * Opens the system file picker and resolves with the chosen files (none if it is cancelled).
 * The input is created and dropped here, so no component has to host a hidden one.
 */
export function pickFiles(): Promise<File[]> {
    return new Promise((resolve) => {
        const input = document.createElement('input');

        input.type = 'file';
        input.multiple = true;
        input.addEventListener('change', () => resolve(Array.from(input.files ?? [])), { once: true });
        input.addEventListener('cancel', () => resolve([]), { once: true });
        input.click();
    });
}
