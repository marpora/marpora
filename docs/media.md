# Images, animation and video

On desktop, paste an image with **Cmd V / Ctrl V**, drop an image/video file, or choose **Media → Choose file**. Save an unsaved document first; Marpora opens its normal Save dialog before importing. Canceling leaves the Markdown unchanged.

Copies are stored under `assets/` beside the saved document, with unique filenames. Markdown uses relative paths. Source files are not moved or overwritten. PNG, JPEG, GIF, WebP, MP4 and WebM are accepted, up to 20 MB each. Desktop validates the file signature as well as the declared type. Media stays local. Browser development embeds data URLs instead of writing to the uploaded folder.

An insertion is one undoable text edit. If you keep typing during an import, the insertion position follows the edit. Imported resources remain on disk after Undo so Redo and other documents can still use them. Automatic orphan cleanup is not implemented.

## Layout

The Media panel offers a description, width and slide layout. Width `0` preserves the natural size. Inline images work in documents and slides. Left/right/background presets use Marp's portable extended image syntax:

```markdown
![width:640px An annotated diagram](assets/diagram.png)

![bg left:50% System overview](assets/diagram.png)

![bg right:50% System overview](assets/diagram.png)

![bg The setting](assets/scene.jpg)
```

Click a rendered image to reveal its source, place the cursor inside the image Markdown, then use **Media → Apply to image**. This changes only the alt/directive portion in one undoable edit, preserving the original URL and optional title. An empty description field preserves the existing descriptive alt text. Advanced crops and background sizing remain available directly in Marp syntax.

Live editing displays local images and GIFs; slide preview evaluates the Marp layout. Native drag handles and free-positioned image boxes are not part of this iteration.

## Videos

An imported video becomes standard HTML inside Markdown:

```html
<video controls preload="metadata" playsinline src="assets/clip.mp4"></video>
```

Document/slide previews and the audience window keep native playback controls. Hidden-slide videos pause when navigating. Local video sources are resolved for preview, frozen into the audience deck and embedded in standalone HTML exports. Actual codec support depends on the system WebView/browser. Play a representative file on the intended presentation machine.

GIF/WebP animation requires no authored scripts. Embedded third-party iframes and arbitrary JavaScript remain disabled. Lottie and scripted animations are not implemented. PDF exports are static; use HTML or the live presentation for motion and playback. Existing presentation payload limits also apply to embedded media.

Keep the Markdown and assets together when moving a project. Saving the Markdown alone to another directory does not copy its linked assets. Relative media is resolved inside the granted document folder or workspace; an `assets` symlink cannot redirect new imports elsewhere.

Reference: [Marpit image syntax](https://marpit.marp.app/image-syntax).
