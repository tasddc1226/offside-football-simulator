import type { Translation } from '../core';
import type { SettingsMsgs } from '../ko/settings';

export const settings: Translation<SettingsMsgs> = {
  textSizeTitle: '文字サイズ',
  textSizeBody: 'すぐに反映され、この端末に保存されます。',
  textSizeSmall: '小さい',
  textSizeStandard: '標準',
  textSizeLarge: '大きい',
  textSizeExtraLarge: 'とても大きい',
  title: '設定',
  darkTitle: 'ダークモード',
  darkBodyWeb: '暗い画面に切り替えます。この端末に保存されます。',
  darkBodyApp: '暗い画面で表示します。この端末に保存されます。',
  barAutoHideTitleApp: '下部メニューを自動で隠す',
  barAutoHideBodyApp:
    '下にスクロールすると下部メニューが隠れ、上にスクロールすると戻ります。この端末に保存されます。',
  hapticsTitleApp: '振動',
  hapticsBodyApp: '選択や結果の瞬間に短く振動します。この端末に保存されます。',
  sfxBodyApp: '強化・報酬・試合結果のときに短い音を鳴らします。マナーモードでは鳴りません。',
  langTitle: '言語',
  langBody: 'ゲーム画面とイベントの言語を変えます。この端末に保存されます。',
  sheetTitle: '仕事モード',
  sheetBodyBefore: 'ゲーム画面をスプレッドシートに変えて音を消します。',
  sheetBodyAfter:
    '（数字の1の左のキー）でオン・オフします。PCブラウザ専用で、この端末に保存されます。',
  sfxTitle: '効果音',
  sfxBody: 'ボタンのクリック音と、強化・報酬・試合結果の効果音を鳴らします。',
  bgmTitle: 'BGM',
  bgmBody:
    '記録室・選手詳細では別の曲が流れます。画面上部のスピーカーボタンでもオン・オフできます。',
  bgmVolume: 'BGMの音量',
  bgmVolumeNote: 'この端末では、BGMの音量は端末の音量ボタンで調整します。',
  musicCredit: '音楽:',
  namePublicTitle: '選手名を公開',
  namePublicBody:
    'ホームのライブ状況・殿堂・サーバー初の実績に選手名が表示されます。オフにすると「匿名のフォワード」のように表示され、次のシーズンの記録から反映されます。実名は使わないことをおすすめします。',
  analyticsTitle: 'アプリ利用分析への同意（任意）',
  analyticsBodyIos:
    '同意すると、Google Analyticsで画面の訪問とキャリアの開始・進行・引退、端末・アプリのバージョン・セッション情報を分析します。他社のアプリやウェブサイトをまたいで利用者を追跡する目的には使いません。選手名・アカウント情報・セーブファイルは送信しません。いつでもオフにでき、同意前の活動は送信しません。',
  analyticsBody:
    '同意すると、Google Analyticsで画面の訪問とキャリアの開始・進行・引退、端末・アプリのバージョン・セッション情報を分析します。Androidアプリでは、広告からのインストールを測るため、インストールと起動の事実をMetaにも送ります。選手名・アカウント情報・セーブファイルは送信しません。いつでもオフにでき、同意前の活動は送信しません。',
  help: 'ヘルプ',
  installGuide: 'ホーム画面に追加',
  guide: 'ゲームガイド',
  fairness: '確率と公正さ',
  faq: 'よくある質問',
  legal: 'サービスポリシー',
  terms: '利用規約',
  privacy: 'プライバシーポリシー',
  tapToChange: 'タップして変更',
  close: '閉じる',
  consentCardTitle: '利用分析と計測への同意',
  consentAll: 'すべてに同意',
  consentPick: '選んだ項目のみ同意',
  consentSave: '選択内容を保存',
  consentFailToast:
    '流入と購入の関連付けをサーバーに反映できませんでした。設定からもう一度選んでください。',
  consentAria: '任意の利用分析',
  consentTitle: 'ゲーム改善のための利用分析',
  consentOptional: '（任意）',
  consentBody1:
    '同意すると、Google Analyticsが訪問経路、画面の移動、キャリアの開始・シーズン完了・引退・シェアボタンの利用をCookieで分析します。名前とキャリアIDは送信しません。同意しなくても、ゲームは同じように遊べます。',
  consentMeta:
    '広告からの訪問を測るため、Meta（Facebook・Instagram）ピクセルも使います。Cookieで訪問とキャリア開始・最初のシーズン完了・App Storeボタンの利用だけをMetaに送ります。',
  consentBody2:
    '分析情報はGoogleの海外サーバーで処理され、ユーザー・イベントデータは2か月間保管されます。設定からいつでも変更できます。',
  acquisitionTitle: '流入とアプリ購入の関連付け',
  acquisitionBody:
    '同意すると、広告からの訪問、ゲーム開始、アプリへの移動をOFFSIDEのサーバーに記録します。同じGoogle・Appleアカウントでログインすると、30日以内の流入と確認済みのアプリ購入を関連付けます。ログインは任意で、90日を過ぎた流入記録は毎日順次削除します。アカウント情報を広告会社やGoogle Analyticsに送りません。撤回すると関連付けの記録を削除します。古い同意要求を防ぐ撤回マーカーはアカウント削除まで保管します。7日を過ぎたアプリ購入の送信待ち記録は次のアプリ操作時に削除します。',
  acquisitionRetry:
    'サーバーに反映できませんでした。もう一度押してください。撤回の処理中は、この端末から新しい記録を送りません。 元のアカウントの設定で、このボタンから撤回を再試行してください。アカウントを変更した場合は、元のアカウントにログインし直してください。',
  consentMore: '詳しく見る',
  consentNow: '現在:',
  consentGranted: '同意',
  consentDenied: '同意しない',
  consentUnset: '未選択',
  consentAgree: '分析に同意',
  consentDefaultNote:
    'お住まいの地域では最初からオンになっています。オフにするにはチェックを外して保存してください。',
  consentRevokeNote:
    '撤回すると以降の収集は止まり、このブラウザの分析用Cookie・記録を削除します。すでに送信された情報は自動では削除されません。',
  reviewTitle: 'ストアレビュー',
  reviewBody: 'プレイして感じたことをストアに書いてください。',
  reviewOpening: 'ストアを開いています…',
  reviewBtn: 'ストアにレビューを書く',
  reviewFail: 'ストアを開けませんでした。少し時間をおいてもう一度お試しください。',
  appVersion: (p: { version: string; build: string }) =>
    `アプリバージョン ${p.version} (${p.build})`,
  updateId: (p: { id: string }) => `アップデート ${p.id}`,
  updateEmbedded: 'アップデートなし（インストール時のまま）',
};
