# Mini Authenticator

Mini Authenticator is a lightweight Chrome extension for time-based two-factor authentication. Save named accounts, find them by name, and copy their current codes from the toolbar.

## Install from source

1. Clone this repository or download its ZIP and extract it.
2. In Chrome, open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the folder that contains `manifest.json`.
4. Open **Mini Authenticator** from the Extensions menu. Pin it to the toolbar for quick access.

The repository bundles all runtime files, including the QR decoder.

## Add an account

- **Scan a setup QR code.** Open the service’s two-factor authentication setup page and make the QR code visible. In Mini Authenticator, click **Scan QR**, then drag around the code and its border directly on the page. Release to scan, review the account name, and click **Save key**. Press **Esc** to cancel the selection.
- **Enter a setup key.** Click **Add key**, enter a name and the Base32 setup key provided by the service, then click **Save key**.

Mini Authenticator generates six-digit TOTP codes using SHA-1 and a 30-second interval. The countdown shows when the codes refresh. Use the search field to find an account and **Copy** to copy its current code.

## Privacy and permissions

Setup keys are stored in Chrome’s local extension storage without an additional encryption layer. Codes are generated on your device. When you release the QR selection, Chrome captures the visible tab into memory. Mini Authenticator decodes only your selected rectangle locally and discards the screenshot.

| Permission | Purpose |
| --- | --- |
| `storage` | Save accounts locally and hold scanned keys temporarily for review. |
| `activeTab` | Access the current tab when you invoke the extension. |
| `scripting` | Display the QR selection overlay on that tab. |

## Maintainer

**Shoaib Shams** is a senior software developer focused on Laravel, PHP, and backend systems. [Website](https://shoaibshams.cloud/) · [shoaibshamshere@gmail.com](mailto:shoaibshamshere@gmail.com)

Bug reports and pull requests are welcome. Please use fictional setup keys in examples and send security reports by email.

## License

Mini Authenticator is available under the [MIT License](LICENSE). It bundles [jsQR 1.4.0](https://github.com/cozmo/jsQR) for QR decoding under the [Apache License 2.0](vendor/jsqr-1.4.0/LICENSE).
