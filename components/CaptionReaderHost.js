import React, { useEffect, useState } from "react";
import CaptionReader from "./CaptionReader";
import { completeCaption, registerCaptionHost } from "../util/captionReading";

// The one hidden WebView of the app, mounted in App.js. Whoever needs a caption calls readCaption (util/captionReading.js).
export default function CaptionReaderHost() {
  const [url, setUrl] = useState(null);
  useEffect(() => registerCaptionHost({ start: setUrl, stop: () => setUrl(null) }), []);
  // keyed by link: each request gets a fresh page and a fresh timeout
  return url ? <CaptionReader key={url} url={url} onDone={completeCaption} /> : null;
}
