# 連想しりとり

しりとりに「前の言葉から連想できること」というルールを足した、2人対戦ゲームです。スマホ1台を交代で使うか、オンラインで対戦できます。
連想できているかは、このゲーム専用の「ミニくーちゃん」が判定します。APIキーや会員登録はいりません。

## 公開のしかた（GitHub Pages）

1. Settings → Pages を開く
2. Source を「Deploy from a branch」、Branch を「main」「/ (root)」にして Save
3. 表示された URL をスマホで開く

## ルール

- 前の言葉の最後の音で始まり、前の言葉から連想できる言葉をつなぐ
- 連想度は100点満点。10回ずつ言った合計が高い方の勝ち（5・10・20回から選べる）
- NG、「ん」で終わる、パス、時間切れは0点で、1回分に数える
- NG でも1回だけ、理由を説明して再判定してもらえる
- 2人続けてつながらなかったら、新しい言葉に変わる
- 設定で「ハートがなくなるまで」の勝負や、「ふたりで」OK / NG を決める判定にも変えられる

## ミニくーちゃんの採点（`brain.js`）

| 項目（各25点） | 計算のしかた |
|---|---|
| 意味 | 言葉の意味を128個の数で表したデータでの近さ |
| 思いつき | 5万語の中で何番目に近い言葉か |
| Wiki | 日本語版 Wikipedia の同じ記事に出てくる度合い |
| 濃さ | 片方が出る記事のうち、もう片方も出る割合 |

Wikipedia につながらない時は、上の2つを2倍にして採点します。人が当然と思う連想を NG にすることもあります。

## オンライン対戦

部屋を作った人の端末が進行と判定をして、PeerJS で相手の端末と直接つなぎます。最初に相手を見つける時だけ、PeerJS の無料の公開サーバーを使います。回線によってはつながらないことがあります。

## 使っているもの

- 単語ベクトル：[chiVe](https://github.com/WorksApplications/chiVe)（Apache-2.0）。[spaCy ja_core_news_lg 3.8.0](https://github.com/explosion/spacy-models)（CC BY-SA 4.0）に入っているものを5万語・128次元に縮めて使用
- よみと表記：[SudachiDict](https://github.com/WorksApplications/SudachiDict)（Apache-2.0）、[wordfreq](https://github.com/rspeer/wordfreq)（データは CC BY-SA 4.0）
- 通信：[PeerJS](https://peerjs.com)（MIT）
- `data/` のファイルは上記を加工したもので、CC BY-SA 4.0 で公開します
