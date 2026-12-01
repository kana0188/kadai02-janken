// 心理戦じゃんけん の動き
// ※ index.html の body の最後で読み込む（HTMLの部品ができてから実行するため）

// ==============================
// 1. 基本データ
// ==============================
// 手は数字で扱う → 0:グー 1:チョキ 2:パー
const HANDS = ["グー", "チョキ", "パー"];

// コンピュータの作戦（3段階の読み合い）
// honest  : 宣言どおりに出す
// ura     : 裏をかく（宣言を信じた相手に勝つ手を出す）
// uraura  : 裏の裏をかく（裏を読んだ相手に勝つ手を出す）
const STRATEGIES = ["honest", "ura", "uraura"];

// プレイヤーの読み方を数える（コンピュータが学習に使う）
// trust      : 宣言を信じた
// readUra    : 「裏をかいてくる」と読んだ
// readUraura : 「裏の裏をかいてくる」と読んだ
let playerReads = { trust: 0, readUra: 0, readUraura: 0 };

let declaredHand = 0;   // 今回コンピュータが宣言した手
let score = { win: 0, lose: 0, draw: 0 };
let honestCount = 0;    // コンピュータが宣言どおりに出した回数
let round = 0;
let isWaiting = false;  // 結果表示中はボタンを押せないようにする
let nextTimer = null;   // 次のラウンドを始めるタイマー（リセット時に止める）

// 分析用の記録
let handCount = [0, 0, 0];      // あなたが出した手の回数 [グー, チョキ, パー]
let lastResult = null;          // 前回の勝敗
let lastPcHand = null;          // 前回コンピュータが出した手
let afterLose = { total: 0, beatLast: 0 }; // 負けた次の回の行動

const ANALYSIS_INTERVAL = 5;    // 何回ごとに分析するか

// 宣言のセリフ（{hand} が手の名前に置き換わる）
const DECLARE_LINES = [
    "私は「{hand}」を出します。",
    "次は絶対に「{hand}」です。信じてください。",
    "正直に言いますね。「{hand}」です。",
    "「{hand}」を出します。……たぶん。",
    "ふふ、今回は「{hand}」にしようかな。"
];

// 心の声（作戦を考えているふりのセリフ）
const INNER_VOICES = [
    "（さあ、どう出る……？）",
    "（人間は宣言を信じやすいからな……）",
    "（前回の動きは覚えているぞ）",
    "（顔に出てるよ）",
    "（今度こそ読み切ってやる）"
];

// ==============================
// 2. 便利な関数
// ==============================

// 0〜max-1 のランダムな整数を返す
function randomInt(max) {
    return Math.floor(Math.random() * max);
}

// 配列からランダムに1つ選ぶ
function pickOne(array) {
    return array[randomInt(array.length)];
}

// 勝敗判定：player の手 と pc の手を比べる
// (player - pc + 3) % 3 が 0ならあいこ、1なら負け、2なら勝ち
function judge(player, pc) {
    const result = (player - pc + 3) % 3;
    if (result === 0) return "draw";
    if (result === 2) return "win";
    return "lose";
}

// 作戦から実際に出す手を決める
// 例）宣言がグー(0)のとき
//   honest → グー(0)
//   ura    → 宣言を信じた相手はパーを出す → パーに勝つチョキ(1)
//   uraura → 裏を読んだ相手はグーを出す → グーに勝つパー(2)
function handFromStrategy(strategy, declared) {
    if (strategy === "honest") return declared;
    if (strategy === "ura") return (declared + 1) % 3;
    return (declared + 2) % 3; // uraura
}

// プレイヤーがどう読んで出したかを判定する
function readOfPlayer(player, declared) {
    if (player === (declared + 2) % 3) return "trust";  // 宣言に勝つ手 = 信じた
    if (player === declared) return "readUra";          // 宣言と同じ手 = 裏を読んだ
    return "readUraura";                                // 残り = 裏の裏を読んだ
}

// ==============================
// 3. コンピュータの作戦決め（心理戦の中心）
// ==============================
// プレイヤーの「読み方のクセ」に勝てる作戦ほど選ばれやすくする
//   信じがち        → 裏をかく(ura) が有利
//   裏を読みがち     → 裏の裏(uraura) が有利
//   裏の裏を読みがち → 正直(honest) が有利
function decideStrategy() {
    const weights = {
        honest: 1 + playerReads.readUraura,
        ura: 1 + playerReads.trust,
        uraura: 1 + playerReads.readUra
    };

    // 重み付きランダム（重みが大きい作戦ほど当たりやすいくじ引き）
    const total = weights.honest + weights.ura + weights.uraura;
    let r = Math.random() * total;
    for (let i = 0; i < STRATEGIES.length; i++) {
        const s = STRATEGIES[i];
        if (r < weights[s]) return s;
        r -= weights[s];
    }
    return "honest";
}

// ==============================
// 4. 画面の処理
// ==============================

// 新しいラウンドを始める（宣言する）
function startRound() {
    declaredHand = randomInt(3);
    const line = pickOne(DECLARE_LINES).replace("{hand}", HANDS[declaredHand]);

    $("#declare").text(line);
    $("#inner_voice").text(round >= 2 ? pickOne(INNER_VOICES) : "");
    $("#pc_face").text("😏");
    $("#hands").removeClass("disabled");
    isWaiting = false;
}

// プレイヤーが手を出したときの処理
function play(playerHand) {
    if (isWaiting) return;
    isWaiting = true;
    $("#hands").addClass("disabled");
    round++;

    // コンピュータの手を決める
    const strategy = decideStrategy();
    const pcHand = handFromStrategy(strategy, declaredHand);
    if (strategy === "honest") honestCount++;

    // 勝敗
    const result = judge(playerHand, pcHand);
    score[result]++;

    // プレイヤーの読み方を記録（次回からの学習に使う）
    playerReads[readOfPlayer(playerHand, declaredHand)]++;

    // 分析用の記録
    handCount[playerHand]++;
    if (lastResult === "lose") {
        afterLose.total++;
        // 前回負けた相手の手に勝つ手を出したか（例：前回グーに負けた → 今回パー）
        if (playerHand === (lastPcHand + 2) % 3) afterLose.beatLast++;
    }
    lastResult = result;
    lastPcHand = pcHand;

    // 表示
    if (result === "win") {
        $("#judgment").text("勝ち！");
        $("#pc_face").text("😱");
    } else if (result === "lose") {
        $("#judgment").text("負け…");
        $("#pc_face").text("😎");
    } else {
        $("#judgment").text("あいこ");
        $("#pc_face").text("🤔");
    }

    // 実際に出した手と、どの作戦だったかを明かす
    let revealText = "コンピュータは「" + HANDS[pcHand] + "」！ ";
    if (strategy === "honest") {
        revealText += "「正直に言ったでしょう？」";
    } else if (strategy === "ura") {
        revealText += "「宣言はウソでした（裏をかいた）」";
    } else {
        revealText += "「裏の裏をかきました」";
    }
    $("#reveal").text(revealText);

    $("#win").text(score.win);
    $("#lose").text(score.lose);
    $("#draw").text(score.draw);
    $("#honest_rate").text(Math.round(honestCount / round * 100) + "%");

    // 履歴を上に追加
    const resultLabel = { win: "勝ち", lose: "負け", draw: "あいこ" }[result];
    $("#history").prepend(
        "<li>第" + round + "戦：宣言「" + HANDS[declaredHand] + "」→ 実際「" +
        HANDS[pcHand] + "」／ あなた「" + HANDS[playerHand] + "」… " + resultLabel + "</li>"
    );

    // 5回ごとに思考パターンを分析
    if (round % ANALYSIS_INTERVAL === 0) {
        showAnalysis();
    }

    // 少し待ってから次のラウンドへ
    nextTimer = setTimeout(startRound, 1500);
}

// ==============================
// 5. 思考パターンの分析
// ==============================
function showAnalysis() {
    // (1) 宣言に対する読み方のタイプ
    const reads = [
        { key: "trust", count: playerReads.trust },
        { key: "readUra", count: playerReads.readUra },
        { key: "readUraura", count: playerReads.readUraura }
    ];
    // 回数が多い順に並べ替え
    reads.sort(function (a, b) {
        return b.count - a.count;
    });
    const top = reads[0];

    let typeName = "";
    let typeText = "";
    if (top.count === reads[1].count) {
        // 1位が同点ならクセが読めない
        typeName = "気まぐれタイプ";
        typeText = "宣言を信じたり疑ったり、読み方がバラバラ。……正直、一番やりにくい相手です。";
    } else if (top.key === "trust") {
        typeName = "素直タイプ";
        typeText = "宣言を信じて、それに勝つ手を出しがち。人を信じられるのは素敵ですが、私は嘘をつきますよ。";
    } else if (top.key === "readUra") {
        typeName = "疑り深いタイプ";
        typeText = "「どうせ嘘でしょ」と、裏をかかれる前提で動いています。その疑いも、計算済みです。";
    } else {
        typeName = "深読みタイプ";
        typeText = "裏の裏まで読もうとしています。考えすぎて、正直な宣言にやられやすいはず。";
    }

    // (2) よく出す手
    const maxCount = Math.max(handCount[0], handCount[1], handCount[2]);
    const favorite = handCount.indexOf(maxCount);
    let handText = "";
    if (maxCount >= Math.ceil(round / 2)) {
        handText = "迷ったときは「" + HANDS[favorite] + "」に頼りがち（" + round + "回中" + maxCount + "回）。";
    } else {
        handText = "出す手の偏りは少なめ。バランス型ですね。";
    }

    // (3) 負けた次の行動
    let loseText = "";
    if (afterLose.total >= 2 && afterLose.beatLast / afterLose.total >= 0.5) {
        loseText = "負けた直後は、さっき負けた手に勝つ手を出しがち（" +
            afterLose.total + "回中" + afterLose.beatLast + "回）。リベンジ派ですね。";
    } else if (afterLose.total >= 2) {
        loseText = "負けた直後でも引きずらず、手を切り替えられています。";
    }

    // 画面に表示
    let html = "<div class='analysis-title'>🔍 " + round + "戦分のあなたを分析しました</div>";
    html += "<div class='analysis-type'>あなたは「" + typeName + "」</div>";
    html += "<div>・" + typeText + "</div>";
    html += "<div>・" + handText + "</div>";
    if (loseText !== "") {
        html += "<div>・" + loseText + "</div>";
    }
    html += "<div>（信じた " + playerReads.trust + "回 ／ 裏を読んだ " + playerReads.readUra +
        "回 ／ 裏の裏を読んだ " + playerReads.readUraura + "回）</div>";

    $("#analysis").html(html).fadeIn();
    $("#pc_face").text("🧐");
}

// ==============================
// 6. リセット
// ==============================
function resetGame() {
    clearTimeout(nextTimer); // 待機中の次ラウンドを止める

    playerReads = { trust: 0, readUra: 0, readUraura: 0 };
    score = { win: 0, lose: 0, draw: 0 };
    honestCount = 0;
    round = 0;
    handCount = [0, 0, 0];
    lastResult = null;
    lastPcHand = null;
    afterLose = { total: 0, beatLast: 0 };

    $("#judgment").text("-");
    $("#reveal").text("");
    $("#win").text(0);
    $("#lose").text(0);
    $("#draw").text(0);
    $("#honest_rate").text("-");
    $("#history").empty();
    $("#analysis").hide().empty();

    startRound();
}

// ==============================
// 7. ボタンのクリックイベント
// ==============================
$("#reset_btn").on("click", function () {
    resetGame();
});
$("#gu_btn").on("click", function () {
    play(0);
});
$("#cho_btn").on("click", function () {
    play(1);
});
$("#par_btn").on("click", function () {
    play(2);
});

// 最初のラウンドを開始
startRound();
