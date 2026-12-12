# Native layout tests

`nativeLayout.js` lays out a rendered tree (`screen.toJSON()`) with Yoga, the flexbox engine React Native uses on
iOS and Android. The web preview uses CSS flexbox, which forgives layouts that break on a phone (for example a
`flex: 1` child inside a parent with no height: 0 tall on the phone, fine on the web).

```js
const layout = await nativeLayout(screen.toJSON(), { width: 393, height: 852 });
expectOnScreen(layout, screen.getByText("המשך")); // has a size and is inside the screen and its clips
layoutOf(layout, el).frame;                        // { x, y, width, height }
```

Text is measured roughly (0.55em a character). It checks layout only: colour, blur and native drawing still
need a look on a device.
