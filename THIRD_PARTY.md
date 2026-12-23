# Third-party work

| What | Where | Licence |
| --- | --- | --- |
| Line model, "anime" style | [informative-drawings](https://github.com/carolineec/informative-drawings) by Caroline Chan, Frédo Durand and Phillip Isola | MIT, below |
| ONNX version of that model | [Informative-Drawings-ONNX-Sample](https://github.com/Kazuhito00/Informative-Drawings-ONNX-Sample) by Kazuhito Takahashi | MIT, below |
| Face landmarker and selfie segmenter | [MediaPipe](https://ai.google.dev/edge/mediapipe/solutions/guide) by Google | Apache 2.0 |
| Model runtime | [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) by Microsoft | MIT |
| Typeface | [STIX Two Text](https://github.com/stipub/stixfonts) | SIL Open Font License 1.1 |
| Example photo | NASA portrait of Eileen Collins, from the [scikit-image](https://scikit-image.org) samples | Public domain |

`public/models/line-art.onnx` was changed for this project: its weights are stored in 8 bits, which takes it from 18 MB to 5 MB, and it accepts any image size.

## Licence of the line model

```
MIT License

Copyright (c) 2022 Caroline Chan

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Licence of the ONNX version

```
MIT License

Copyright (c) 2022 KazuhitoTakahashi

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
