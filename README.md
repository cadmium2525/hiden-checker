# 秘伝診断

LINE モンスターファームの秘伝を100点満点で評価する非公式ファンツールです。点数は独自の目安です。

- 単体は「モンスター詳細」の伝授タブまたは「秘伝一覧」のスクリーンショットを1枚用意します。
- 親・祖父母は3体分を指定します。単体点の平均を75点分、共通秘伝を25点分で評価します。
- 画像がない場合は手入力できます。読み取った名前と星数は確認し、必要に応じて修正してください。
- 結果画像は端末に保存できます。「保存画像に元のスクショを含める」をオフにすると、元画像の代わりに入力した秘伝一覧が入ります。ページを閉じると診断データは消えます。

## 配信

静的ファイルのみで動きます。GitHub Pages は main ブランチのルートを指定してください。ビルド、APIキー、データベースは不要です。公開リポジトリでの GitHub Pages の無料利用枠を想定しています。

ローカルではこのフォルダで次のコマンドを実行し、http://localhost:8000/ を開きます。

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

ブラウザの制約があるため、ファイルを直接開くと画像認識が動作しない場合があります。

## ファイルと外部ライブラリ

- index.html に採点、画像認識、画面操作、画像出力の処理を収録しています。
- style.css、screens.css、assets 直下の SVG と WebP は画面のデザインに使用します。
- assets/ocr は配布元のツールに同梱された [Tesseract.js](https://github.com/naptha/tesseract.js)、[Tesseract.js-core](https://github.com/naptha/tesseract.js-core)、[日本語学習データ](https://github.com/tesseract-ocr/tessdata) です。画像認識はブラウザ上で完結し、入力画像は外部送信しません。
- 秘伝一覧の参考資料は[秘伝効果一覧](https://line-monster-farm-tetteikouryaku.com/ikusei/hiden-kouka.html)です。
