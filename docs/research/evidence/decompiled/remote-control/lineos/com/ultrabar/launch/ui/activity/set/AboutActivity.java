package com.ultrabar.launch.ui.activity.set;

import android.app.Dialog;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Build;
import android.os.Bundle;
import android.text.Editable;
import android.text.TextWatcher;
import android.util.Log;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;
import androidx.constraintlayout.utils.widget.ImageFilterView;
import chief.bean.LastVersion;
import chief.bean.Version;
import chief.utils.BackupConfigUtils;
import chief.utils.FetchVersion;
import chief.utils.InstallUtils;
import chief.utils.RxUtils;
import com.ultrabar.launch.BuildConfig;
import com.ultrabar.launch.R;
import com.ultrabar.launch.common.base.BaseActivity;
import com.ultrabar.launch.common.bean.AppData;
import com.ultrabar.launch.common.utils.AnimatorUtils;
import com.ultrabar.launch.common.utils.AppUtils;
import com.ultrabar.launch.common.utils.Constants;
import com.ultrabar.launch.common.utils.SharedPreferencesUtils;
import com.ultrabar.views.RedDotView;
import io.reactivex.Observable;
import io.reactivex.ObservableEmitter;
import io.reactivex.ObservableOnSubscribe;
import io.reactivex.ObservableSource;
import io.reactivex.Observer;
import io.reactivex.disposables.Disposable;
import java.io.File;
import java.util.List;
import java.util.Optional;
import java.util.function.Consumer;
import java.util.function.Function;
import org.apache.commons.lang3.StringUtils;
import xilef.util.base.LogUtils;

/* JADX INFO: loaded from: classes3.dex */
public class AboutActivity extends BaseActivity implements View.OnClickListener, View.OnLongClickListener {
    private static final String TAG = "AboutActivity";
    private List<BackupConfigUtils.Backup<AppData>> mBackList;
    private ImageFilterView mBridgeBg;
    private TextView mFv;
    private RedDotView mFvDot;
    private View mFw;
    private LastVersion mLastApp;
    private LastVersion mLastOTA;
    private LastVersion mLastServ;
    private ImageFilterView mLineOSBg;
    private NewVersion mNewVerDialog;
    private ImageFilterView mOTABg;
    private TextView mSev;
    private RedDotView mSevDot;
    private View mSew;
    private TextView mSv;
    private RedDotView mSvDot;
    private View mSw;
    private View serialView;
    private FetchVersion mFetch = null;
    private TextView mDeviceID = null;
    private final BroadcastReceiver mReceiver = new BroadcastReceiver() { // from class: com.ultrabar.launch.ui.activity.set.AboutActivity.3
        @Override // android.content.BroadcastReceiver
        public void onReceive(Context context, Intent intent) {
            if (AboutActivity.this.mNewVerDialog != null) {
                AboutActivity.this.mNewVerDialog.dismiss();
            }
            intent.getStringExtra("android.content.pm.extra.PACKAGE_NAME");
            int intExtra = intent.getIntExtra("android.content.pm.extra.STATUS", 1);
            AboutActivity.this.fetch();
            if (intExtra == 0) {
                Toast.makeText(AboutActivity.this, R.string.install_finished, 0).show();
            } else {
                intent.getStringExtra("android.content.pm.extra.STATUS_MESSAGE");
                Toast.makeText(AboutActivity.this, R.string.install_fail, 0).show();
            }
        }
    };

    @Override // androidx.fragment.app.FragmentActivity, androidx.activity.ComponentActivity, androidx.core.app.ComponentActivity, android.app.Activity
    protected void onCreate(Bundle bundle) {
        super.onCreate(bundle);
        setContentView(R.layout.activity_about);
        this.mFv = (TextView) findViewById(R.id.fv);
        this.serialView = findViewById(R.id.serial);
        this.mDeviceID = (TextView) findViewById(R.id.device_id);
        this.mSv = (TextView) findViewById(R.id.sv);
        this.mSev = (TextView) findViewById(R.id.sev_v);
        this.mSvDot = (RedDotView) findViewById(R.id.sw_new_ver);
        this.mFvDot = (RedDotView) findViewById(R.id.fw_new_ver);
        this.mSevDot = (RedDotView) findViewById(R.id.sev_new_ver);
        this.mFw = findViewById(R.id.fw);
        this.mSw = findViewById(R.id.sw);
        this.mSew = findViewById(R.id.sev_view);
        this.mLineOSBg = (ImageFilterView) findViewById(R.id.line_os_bg);
        this.mBridgeBg = (ImageFilterView) findViewById(R.id.bridge_bg);
        this.mOTABg = (ImageFilterView) findViewById(R.id.ota_bg);
        this.mFw.setOnClickListener(this);
        this.mFw.setOnLongClickListener(this);
        this.mSw.setOnClickListener(this);
        this.mSw.setOnLongClickListener(this);
        this.mSew.setOnClickListener(this);
        this.mSew.setOnLongClickListener(this);
        this.serialView.setOnLongClickListener(this);
        init();
    }

    @Override // android.view.View.OnLongClickListener
    public boolean onLongClick(View view) {
        if (view == this.serialView) {
            if (SharedPreferencesUtils.getIns().update(new Function() { // from class: com.ultrabar.launch.ui.activity.set.AboutActivity$$ExternalSyntheticLambda2
                @Override // java.util.function.Function
                public final Object apply(Object obj) {
                    return AboutActivity.lambda$onLongClick$0((AppData) obj);
                }
            })) {
                Toast.makeText(this, R.string.flag_has_been_reset, 0).show();
            }
            return true;
        }
        SpecialVersion specialVersion = new SpecialVersion(this);
        if (view == this.mSw || view == this.mSew) {
            specialVersion.setCall(new SpecialVersion.OnNextCall() { // from class: com.ultrabar.launch.ui.activity.set.AboutActivity$$ExternalSyntheticLambda3
                @Override // com.ultrabar.launch.ui.activity.set.AboutActivity.SpecialVersion.OnNextCall
                public final void onInput(String str) {
                    this.f$0.m679lambda$onLongClick$1$comultrabarlaunchuiactivitysetAboutActivity(str);
                }
            });
        } else {
            specialVersion.setCall(new SpecialVersion.OnNextCall() { // from class: com.ultrabar.launch.ui.activity.set.AboutActivity$$ExternalSyntheticLambda4
                @Override // com.ultrabar.launch.ui.activity.set.AboutActivity.SpecialVersion.OnNextCall
                public final void onInput(String str) {
                    this.f$0.m680lambda$onLongClick$2$comultrabarlaunchuiactivitysetAboutActivity(str);
                }
            });
        }
        specialVersion.show();
        return true;
    }

    static /* synthetic */ Boolean lambda$onLongClick$0(AppData appData) {
        appData.setLang(null);
        return true;
    }

    /* JADX INFO: renamed from: lambda$onLongClick$1$com-ultrabar-launch-ui-activity-set-AboutActivity, reason: not valid java name */
    /* synthetic */ void m679lambda$onLongClick$1$comultrabarlaunchuiactivitysetAboutActivity(String str) {
        fetch(str, new Consumer() { // from class: com.ultrabar.launch.ui.activity.set.AboutActivity$$ExternalSyntheticLambda7
            @Override // java.util.function.Consumer
            public final void accept(Object obj) {
                this.f$0.showAppVer((LastVersion) obj);
            }
        });
    }

    /* JADX INFO: renamed from: lambda$onLongClick$2$com-ultrabar-launch-ui-activity-set-AboutActivity, reason: not valid java name */
    /* synthetic */ void m680lambda$onLongClick$2$comultrabarlaunchuiactivitysetAboutActivity(String str) {
        fetch(str, new Consumer() { // from class: com.ultrabar.launch.ui.activity.set.AboutActivity$$ExternalSyntheticLambda5
            @Override // java.util.function.Consumer
            public final void accept(Object obj) {
                this.f$0.showOTAVer((LastVersion) obj);
            }
        });
    }

    private void init() {
        try {
            this.mFetch = new FetchVersion();
            registerReceiver(this.mReceiver, new IntentFilter("com.ultrabar.install"));
            fetch();
        } catch (Exception e) {
            e.printStackTrace();
        }
    }

    /* JADX INFO: Access modifiers changed from: private */
    public void fetch() {
        this.mFv.setText(this.mFetch.getFirmwareVer());
        this.mSv.setText(String.format("%s[%s]", BuildConfig.VERSION_NAME, 9));
        this.mDeviceID.setText(insertNewlineAtMiddle(Build.getSerial()));
        checkBridgeVersion();
        checkVersion();
        getBridgetVersion();
    }

    private void getBridgetVersion() {
        getBridgeVersion().compose(RxUtils.observableToMain()).subscribe(new Observer<VersionInfo>() { // from class: com.ultrabar.launch.ui.activity.set.AboutActivity.1
            @Override // io.reactivex.Observer
            public void onComplete() {
            }

            @Override // io.reactivex.Observer
            public void onSubscribe(Disposable disposable) {
            }

            @Override // io.reactivex.Observer
            public void onNext(VersionInfo versionInfo) {
                AboutActivity.this.mSev.setText(String.format("%s[%s]", versionInfo.versionName, Long.valueOf(versionInfo.versionCode)));
            }

            @Override // io.reactivex.Observer
            public void onError(Throwable th) {
                th.printStackTrace();
            }
        });
    }

    public static String insertNewlineAtMiddle(String str) {
        if (str == null || str.isEmpty()) {
            return str;
        }
        int length = str.length() / 2;
        return str.substring(0, length) + StringUtils.LF + str.substring(length);
    }

    private void checkVersion() {
        this.mFetch.checkAppVersionV4("ultrabar.app", Constants.OAT_APP_CODE).compose(RxUtils.observableToMain()).subscribe(new Observer<Version>() { // from class: com.ultrabar.launch.ui.activity.set.AboutActivity.2
            @Override // io.reactivex.Observer
            public void onComplete() {
            }

            @Override // io.reactivex.Observer
            public void onSubscribe(Disposable disposable) {
            }

            @Override // io.reactivex.Observer
            public void onNext(Version version) {
                AboutActivity.this.call(version);
            }

            @Override // io.reactivex.Observer
            public void onError(Throwable th) {
                LogUtils.w(AboutActivity.TAG, "ERROR:%s", th.getMessage());
            }
        });
    }

    @Override // androidx.appcompat.app.AppCompatActivity, androidx.fragment.app.FragmentActivity, android.app.Activity
    protected void onDestroy() {
        super.onDestroy();
        unregisterReceiver(this.mReceiver);
    }

    class VersionInfo {
        private LastVersion newVersion;
        private long versionCode;
        private String versionName;

        VersionInfo() {
        }
    }

    private Observable<VersionInfo> getBridgeVersion() {
        return Observable.create(new ObservableOnSubscribe<VersionInfo>() { // from class: com.ultrabar.launch.ui.activity.set.AboutActivity.4
            @Override // io.reactivex.ObservableOnSubscribe
            public void subscribe(final ObservableEmitter<VersionInfo> observableEmitter) throws Exception {
                AppUtils.fetchAppVersion(AboutActivity.this, "com.ultrabar.hub", new AppUtils.AppVersionCallback() { // from class: com.ultrabar.launch.ui.activity.set.AboutActivity.4.1
                    @Override // com.ultrabar.launch.common.utils.AppUtils.AppVersionCallback
                    public void onSuccess(String str, long j) {
                        VersionInfo versionInfo = AboutActivity.this.new VersionInfo();
                        versionInfo.versionCode = j;
                        versionInfo.versionName = str;
                        observableEmitter.onNext(versionInfo);
                        observableEmitter.onComplete();
                    }

                    @Override // com.ultrabar.launch.common.utils.AppUtils.AppVersionCallback
                    public void onError(String str) {
                        observableEmitter.onError(new RuntimeException(str));
                        observableEmitter.onComplete();
                    }
                });
            }
        });
    }

    private void checkBridgeVersion() {
        getBridgeVersion().concatMap(new io.reactivex.functions.Function() { // from class: com.ultrabar.launch.ui.activity.set.AboutActivity$$ExternalSyntheticLambda1
            @Override // io.reactivex.functions.Function
            public final Object apply(Object obj) {
                return this.f$0.m678lambda$checkBridgeVersion$5$comultrabarlaunchuiactivitysetAboutActivity((AboutActivity.VersionInfo) obj);
            }
        }).compose(RxUtils.observableToMain()).subscribe(new Observer<VersionInfo>() { // from class: com.ultrabar.launch.ui.activity.set.AboutActivity.5
            @Override // io.reactivex.Observer
            public void onComplete() {
            }

            @Override // io.reactivex.Observer
            public void onSubscribe(Disposable disposable) {
            }

            @Override // io.reactivex.Observer
            public void onNext(VersionInfo versionInfo) {
                AboutActivity.this.mSev.setText(String.format("%s[%s]", versionInfo.versionName, Long.valueOf(versionInfo.versionCode)));
                if (versionInfo.newVersion == null) {
                    return;
                }
                AboutActivity.this.mLastServ = versionInfo.newVersion;
                AboutActivity aboutActivity = AboutActivity.this;
                aboutActivity.setVersionBg(aboutActivity.mBridgeBg, ((long) versionInfo.newVersion.getVersionCode()) > versionInfo.versionCode);
                if (versionInfo.newVersion.getVersionCode() <= versionInfo.versionCode) {
                    AboutActivity.this.mSevDot.setVisibility(8);
                } else {
                    AboutActivity.this.mSevDot.setVisibility(0);
                }
            }

            @Override // io.reactivex.Observer
            public void onError(Throwable th) {
                th.printStackTrace();
            }
        });
    }

    /* JADX INFO: renamed from: lambda$checkBridgeVersion$5$com-ultrabar-launch-ui-activity-set-AboutActivity, reason: not valid java name */
    /* synthetic */ ObservableSource m678lambda$checkBridgeVersion$5$comultrabarlaunchuiactivitysetAboutActivity(final VersionInfo versionInfo) throws Exception {
        return this.mFetch.checkAppVersionV4Optional(Constants.HUB_APP_CODE).map(new io.reactivex.functions.Function() { // from class: com.ultrabar.launch.ui.activity.set.AboutActivity$$ExternalSyntheticLambda9
            @Override // io.reactivex.functions.Function
            public final Object apply(Object obj) {
                return AboutActivity.lambda$checkBridgeVersion$4(versionInfo, (Optional) obj);
            }
        });
    }

    static /* synthetic */ VersionInfo lambda$checkBridgeVersion$4(final VersionInfo versionInfo, Optional optional) throws Exception {
        optional.ifPresent(new Consumer() { // from class: com.ultrabar.launch.ui.activity.set.AboutActivity$$ExternalSyntheticLambda6
            @Override // java.util.function.Consumer
            public final void accept(Object obj) {
                versionInfo.newVersion = (LastVersion) obj;
            }
        });
        return versionInfo;
    }

    private File getSaveFile(Boolean bool) {
        return bool.booleanValue() ? new File("/sdcard/ota.zip") : new File(getCacheDir().toString() + "ota.app");
    }

    private void fetch(String str, final Consumer<LastVersion> consumer) {
        if (str == null || str.isEmpty()) {
            return;
        }
        this.mFetch.checkAppVersionV4(str).compose(RxUtils.observableToMain()).subscribe(new Observer<LastVersion>() { // from class: com.ultrabar.launch.ui.activity.set.AboutActivity.6
            @Override // io.reactivex.Observer
            public void onComplete() {
            }

            @Override // io.reactivex.Observer
            public void onSubscribe(Disposable disposable) {
            }

            @Override // io.reactivex.Observer
            public void onNext(LastVersion lastVersion) {
                consumer.accept(lastVersion);
            }

            @Override // io.reactivex.Observer
            public void onError(Throwable th) {
                th.printStackTrace();
                LogUtils.d(AboutActivity.TAG, "版本查询失败:%s", th.getMessage());
            }
        });
    }

    /* JADX INFO: Access modifiers changed from: private */
    public void call(Version version) {
        appLastVer(version.getAppVersion());
        otaLastVer(version.getOtaVersion());
    }

    /* JADX INFO: Access modifiers changed from: private */
    public void setVersionBg(ImageFilterView imageFilterView, boolean z) {
        if (z) {
            imageFilterView.setImageResource(R.drawable.ver_new_bg);
        } else {
            imageFilterView.setImageResource(R.drawable.ver_bg);
        }
    }

    private void otaLastVer(LastVersion lastVersion) {
        if (lastVersion == null) {
            return;
        }
        this.mLastOTA = lastVersion;
        setVersionBg(this.mOTABg, lastVersion.getVersionCode() > this.mFetch.getFirmwareVerToInt());
        if (lastVersion.getVersionCode() > this.mFetch.getFirmwareVerToInt()) {
            this.mFvDot.setVisibility(0);
        } else {
            this.mFvDot.setVisibility(8);
        }
    }

    private void appLastVer(LastVersion lastVersion) {
        if (lastVersion == null) {
            return;
        }
        this.mLastApp = lastVersion;
        setVersionBg(this.mLineOSBg, lastVersion.getVersionCode() > 9);
        if (lastVersion.getVersionCode() > 9) {
            this.mSvDot.setVisibility(0);
        } else {
            this.mSvDot.setVisibility(8);
        }
    }

    @Override // android.view.View.OnClickListener
    public void onClick(View view) {
        NewVersion newVersion = this.mNewVerDialog;
        if (newVersion != null) {
            newVersion.dismiss();
        }
        if (view == this.mFw && this.mLastOTA != null && this.mFvDot.getVisibility() == 0) {
            AnimatorUtils.scaleTap(view);
            showOTAVer(this.mLastOTA);
        }
        if (view == this.mSw && this.mLastApp != null && this.mSvDot.getVisibility() == 0) {
            showAppVer(this.mLastApp);
        }
        if (view == this.mSew && this.mLastServ != null && this.mSevDot.getVisibility() == 0) {
            showAppVer(this.mLastServ);
        }
    }

    /* JADX INFO: Access modifiers changed from: private */
    public void showAppVer(LastVersion lastVersion) {
        NewVersion newVersion = new NewVersion(this, this.mFetch, lastVersion, getSaveFile(false), new Consumer() { // from class: com.ultrabar.launch.ui.activity.set.AboutActivity$$ExternalSyntheticLambda8
            @Override // java.util.function.Consumer
            public final void accept(Object obj) {
                this.f$0.m681lambda$showAppVer$6$comultrabarlaunchuiactivitysetAboutActivity((File) obj);
            }
        });
        this.mNewVerDialog = newVersion;
        newVersion.show();
    }

    /* JADX INFO: renamed from: lambda$showAppVer$6$com-ultrabar-launch-ui-activity-set-AboutActivity, reason: not valid java name */
    /* synthetic */ void m681lambda$showAppVer$6$comultrabarlaunchuiactivitysetAboutActivity(File file) {
        install(file, InstallUtils.InstallType.APP);
    }

    /* JADX INFO: Access modifiers changed from: private */
    public void showOTAVer(LastVersion lastVersion) {
        if (lastVersion.getDownloadUrl() != null && lastVersion.getDownloadUrl().toLowerCase().endsWith(".zip")) {
            NewVersion newVersion = new NewVersion(this, this.mFetch, lastVersion, getSaveFile(true), new Consumer() { // from class: com.ultrabar.launch.ui.activity.set.AboutActivity$$ExternalSyntheticLambda0
                @Override // java.util.function.Consumer
                public final void accept(Object obj) {
                    this.f$0.m682lambda$showOTAVer$7$comultrabarlaunchuiactivitysetAboutActivity((File) obj);
                }
            });
            this.mNewVerDialog = newVersion;
            newVersion.show();
        }
    }

    /* JADX INFO: renamed from: lambda$showOTAVer$7$com-ultrabar-launch-ui-activity-set-AboutActivity, reason: not valid java name */
    /* synthetic */ void m682lambda$showOTAVer$7$comultrabarlaunchuiactivitysetAboutActivity(File file) {
        install(file, InstallUtils.InstallType.OS);
    }

    private void install(File file, InstallUtils.InstallType installType) {
        try {
            InstallUtils.install(this, file, InstallUtils.Platform.All_WINNER_A133, installType);
        } catch (Throwable th) {
            th.printStackTrace();
        }
    }

    private class NewVersion extends Dialog implements View.OnClickListener {
        private final Button mCancel;
        private final TextView mDesc;
        private Disposable mDisposable;
        private final View mDown;
        private final FetchVersion mFetch;
        private final Consumer<File> mFinishedCall;
        private final View mInfo;
        private final Button mOk;
        private final TextView mProgress;
        private final ProgressBar mProgressBar;
        private final File mSaveFile;
        private final TextView mVer;
        private final LastVersion mVersion;

        public NewVersion(Context context, FetchVersion fetchVersion, LastVersion lastVersion, File file, Consumer<File> consumer) {
            super(context);
            this.mFetch = fetchVersion;
            this.mFinishedCall = consumer;
            this.mVersion = lastVersion;
            this.mSaveFile = file;
            setContentView(R.layout.new_version);
            setCancelable(true);
            setCanceledOnTouchOutside(true);
            getWindow().setLayout(-1, -1);
            TextView textView = (TextView) findViewById(R.id.desc);
            this.mDesc = textView;
            TextView textView2 = (TextView) findViewById(R.id.ver);
            this.mVer = textView2;
            Button button = (Button) findViewById(R.id.cancel);
            this.mCancel = button;
            Button button2 = (Button) findViewById(R.id.ok);
            this.mOk = button2;
            this.mDown = findViewById(R.id.down);
            this.mInfo = findViewById(R.id.info);
            this.mProgressBar = (ProgressBar) findViewById(R.id.progressBar);
            this.mProgress = (TextView) findViewById(R.id.progress);
            textView.setText(lastVersion.getDescribe());
            textView2.setText(lastVersion.getVersionName());
            button2.setOnClickListener(this);
            button.setOnClickListener(this);
        }

        @Override // android.view.View.OnClickListener
        public void onClick(View view) {
            if (this.mCancel == view) {
                callCancel();
            } else if (this.mOk == view && this.mInfo.getVisibility() == 0) {
                startDownload();
            }
        }

        private void callCancel() {
            Disposable disposable = this.mDisposable;
            if (disposable != null) {
                disposable.dispose();
                this.mDisposable = null;
                this.mInfo.setVisibility(0);
                this.mOk.setVisibility(0);
                this.mDown.setVisibility(8);
                return;
            }
            dismiss();
        }

        private void startDownload() {
            final String string = AboutActivity.this.getResources().getString(R.string.updated_fmt);
            if (this.mSaveFile.exists()) {
                this.mSaveFile.delete();
            }
            this.mFetch.download(this.mVersion.getDownloadUrl(), this.mSaveFile, this.mVersion.getSignature()).compose(RxUtils.observableToMain()).subscribe(new Observer<FetchVersion.DownloadProgress>() { // from class: com.ultrabar.launch.ui.activity.set.AboutActivity.NewVersion.1
                @Override // io.reactivex.Observer
                public void onSubscribe(Disposable disposable) {
                    NewVersion.this.mDisposable = disposable;
                    NewVersion.this.mInfo.setVisibility(8);
                    NewVersion.this.mOk.setVisibility(8);
                    NewVersion.this.mDown.setVisibility(0);
                    NewVersion.this.mProgressBar.setProgress(0);
                    NewVersion.this.mProgress.setText("");
                }

                @Override // io.reactivex.Observer
                public void onNext(FetchVersion.DownloadProgress downloadProgress) {
                    NewVersion.this.mProgressBar.setProgress((int) downloadProgress.progress);
                    if (downloadProgress.progress == 100.0f && NewVersion.this.mFinishedCall != null) {
                        NewVersion.this.mProgress.setText(R.string.install);
                        NewVersion.this.mFinishedCall.accept(NewVersion.this.mSaveFile);
                    } else {
                        NewVersion.this.mProgress.setText(String.format(string, Integer.valueOf((int) downloadProgress.progress)));
                    }
                }

                @Override // io.reactivex.Observer
                public void onError(Throwable th) {
                    NewVersion.this.mInfo.setVisibility(0);
                    NewVersion.this.mOk.setVisibility(0);
                    NewVersion.this.mDown.setVisibility(8);
                }

                @Override // io.reactivex.Observer
                public void onComplete() {
                    NewVersion.this.mDisposable = null;
                    Log.d(AboutActivity.TAG, "文件下载完成");
                }
            });
        }
    }

    /* JADX INFO: Access modifiers changed from: private */
    static class SpecialVersion extends Dialog implements View.OnClickListener, TextWatcher {
        private OnNextCall mCall;
        private EditText mInput;
        private View mNext;

        @FunctionalInterface
        public interface OnNextCall {
            void onInput(String str);
        }

        @Override // android.text.TextWatcher
        public void afterTextChanged(Editable editable) {
        }

        @Override // android.text.TextWatcher
        public void beforeTextChanged(CharSequence charSequence, int i, int i2, int i3) {
        }

        public SpecialVersion(Context context) {
            super(context);
            setContentView(R.layout.special_version);
            setCancelable(true);
            setCanceledOnTouchOutside(true);
            getWindow().setLayout(-1, -1);
            this.mInput = (EditText) findViewById(R.id.input);
            this.mNext = findViewById(R.id.next);
            this.mInput.addTextChangedListener(this);
            this.mNext.setOnClickListener(this);
        }

        @Override // android.view.View.OnClickListener
        public void onClick(View view) {
            String string = this.mInput.getText().toString();
            if (string.isEmpty()) {
                this.mCall.onInput(null);
            } else {
                this.mCall.onInput(string);
            }
            dismiss();
        }

        @Override // android.text.TextWatcher
        public void onTextChanged(CharSequence charSequence, int i, int i2, int i3) {
            if (charSequence.length() <= 0) {
                this.mNext.setAlpha(0.6f);
            } else {
                this.mNext.setAlpha(1.0f);
            }
        }

        public void setCall(OnNextCall onNextCall) {
            this.mCall = onNextCall;
        }
    }
}