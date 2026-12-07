package com.ultrabar.hub.server.tcp.handler;

import androidx.core.app.NotificationCompat;
import androidx.core.os.EnvironmentCompat;
import chief.utils.FindUtils;
import com.alibaba.fastjson.JSONException;
import com.alibaba.fastjson.JSONObject;
import com.ultrabar.event.core.SingleEventSource;
import com.ultrabar.hub.R;
import com.ultrabar.hub.common.StaticContext;
import com.ultrabar.hub.common.bean.AuthorizationCode;
import com.ultrabar.hub.common.bean.Config;
import com.ultrabar.hub.common.dialog.AutoDismissDialog;
import com.ultrabar.hub.common.dialog.ConfirmDialog;
import com.ultrabar.hub.common.event.AuthTokenEvent;
import com.ultrabar.hub.common.event.SoundEvent;
import com.ultrabar.hub.common.utils.PrefsHelper;
import com.ultrabar.hub.connect.Connection;
import com.ultrabar.hub.connect.factory.ConnectionFactory;
import com.ultrabar.hub.connect.manager.ConnectManager;
import com.ultrabar.hub.server.tcp.processor.BusinessProcessor;
import io.netty.channel.ChannelHandlerContext;
import io.netty.channel.SimpleChannelInboundHandler;
import java.net.InetSocketAddress;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.function.Consumer;
import java.util.function.Predicate;
import xilef.util.base.LogUtils;

/* JADX INFO: loaded from: classes.dex */
public class TokenAuthHandler extends SimpleChannelInboundHandler<String> {
    private static final int AUTH = 100;
    private static final int MAX_AUTH = 10;
    private static final int REQ_AUTH = 101;
    private static final String TAG = "TokenAuth";
    private final boolean dev;
    private AutoDismissDialog mAutoDismissDialog;
    private ConfirmDialog mDialog;

    @Override // io.netty.channel.ChannelInboundHandlerAdapter, io.netty.channel.ChannelInboundHandler
    public void channelActive(ChannelHandlerContext channelHandlerContext) throws Exception {
    }

    public TokenAuthHandler(boolean z) {
        this.dev = z;
    }

    private void isValid(ChannelHandlerContext channelHandlerContext, JSONObject jSONObject) {
        String string = jSONObject.getString("data");
        String string2 = jSONObject.getString("id");
        if (string == null || string.isEmpty()) {
            fail(channelHandlerContext, string2);
        } else if (isValidToken(string)) {
            authOk(channelHandlerContext, string2);
        } else {
            fail(channelHandlerContext, string2);
        }
    }

    private boolean isValidToken(final String str) {
        List<AuthorizationCode> authorizationCodes = ((Config) PrefsHelper.getInstance().getObject(Config.class)).getAuthorizationCodes();
        if (authorizationCodes.isEmpty()) {
            return false;
        }
        return authorizationCodes.stream().anyMatch(new Predicate() { // from class: com.ultrabar.hub.server.tcp.handler.TokenAuthHandler$$ExternalSyntheticLambda1
            @Override // java.util.function.Predicate
            public final boolean test(Object obj) {
                return ((AuthorizationCode) obj).getCode().equals(str);
            }
        });
    }

    private void fail(ChannelHandlerContext channelHandlerContext, String str) {
        fail(channelHandlerContext, str, 100);
    }

    private void fail(ChannelHandlerContext channelHandlerContext, String str, int i) {
        writeAndFlush(channelHandlerContext, fail(str, i, "auth_fail"));
        if (100 == i) {
            return;
        }
        channelHandlerContext.close();
    }

    private void reject(ChannelHandlerContext channelHandlerContext, String str, String str2) {
        writeAndFlush(channelHandlerContext, fail(str, 101, str2));
        channelHandlerContext.close();
    }

    private void writeAndFlush(ChannelHandlerContext channelHandlerContext, Map<String, Object> map) {
        channelHandlerContext.writeAndFlush(JSONObject.toJSONString(map) + "\n");
    }

    private Map<String, Object> fail(String str, int i, String str2) {
        return create(str, i, -1, str2, null);
    }

    private Map<String, Object> success(String str, int i, Object obj) {
        return create(str, i, 200, null, obj);
    }

    private Map<String, Object> create(String str, int i, int i2, String str2, Object obj) {
        HashMap map = new HashMap();
        map.put("act", Integer.valueOf(i));
        map.put("code", Integer.valueOf(i2));
        map.put("id", str);
        map.put("timestamp", Long.valueOf(System.currentTimeMillis()));
        if (str2 != null) {
            map.put(NotificationCompat.CATEGORY_MESSAGE, str2);
        }
        if (obj != null) {
            map.put("data", obj);
        }
        return map;
    }

    private void authenticate(final ChannelHandlerContext channelHandlerContext, JSONObject jSONObject) {
        if (this.mDialog != null) {
            return;
        }
        final String string = jSONObject.getString("id");
        if (((Config) PrefsHelper.getInstance().getObject(Config.class)).getAuthorizationCodes().size() >= 10) {
            reject(channelHandlerContext, string, "license limit reached. Max 10 authorized devices allowed.");
            return;
        }
        final JSONObject jSONObject2 = jSONObject.getJSONObject("data");
        final String string2 = jSONObject2.getString("id");
        authenticatePending(channelHandlerContext, string);
        StaticContext._this().getHandler().post(new Runnable() { // from class: com.ultrabar.hub.server.tcp.handler.TokenAuthHandler$$ExternalSyntheticLambda0
            @Override // java.lang.Runnable
            public final void run() {
                this.f$0.m264lambda$authenticate$2$comultrabarhubservertcphandlerTokenAuthHandler(jSONObject2, channelHandlerContext, string, string2);
            }
        });
    }

    /* JADX INFO: renamed from: lambda$authenticate$2$com-ultrabar-hub-server-tcp-handler-TokenAuthHandler, reason: not valid java name */
    /* synthetic */ void m264lambda$authenticate$2$comultrabarhubservertcphandlerTokenAuthHandler(JSONObject jSONObject, final ChannelHandlerContext channelHandlerContext, final String str, final String str2) {
        ConfirmDialog confirmDialog = new ConfirmDialog(StaticContext._this(), true);
        this.mDialog = confirmDialog;
        confirmDialog.setWindowAnimations(R.style.new_connection_style);
        String string = jSONObject.getString("name");
        if (string == null) {
            string = EnvironmentCompat.MEDIA_UNKNOWN;
        }
        final String str3 = string;
        this.mDialog.setTitle(String.format(this.mDialog.getContext().getString(R.string.new_connect) + " %s", str3));
        this.mDialog.setOnClickView(new ConfirmDialog.OnClickView() { // from class: com.ultrabar.hub.server.tcp.handler.TokenAuthHandler$$ExternalSyntheticLambda2
            @Override // com.ultrabar.hub.common.dialog.ConfirmDialog.OnClickView
            public final void onClick(ConfirmDialog confirmDialog2, Boolean bool) {
                this.f$0.m263lambda$authenticate$1$comultrabarhubservertcphandlerTokenAuthHandler(channelHandlerContext, str, str2, str3, confirmDialog2, bool);
            }
        });
        final String string2 = StaticContext._this().getString(R.string.deny);
        AutoDismissDialog autoDismissDialogBind = AutoDismissDialog.bind(this.mDialog);
        this.mAutoDismissDialog = autoDismissDialogBind;
        autoDismissDialogBind.start(10000L, new AutoDismissDialog.OnTimerListener() { // from class: com.ultrabar.hub.server.tcp.handler.TokenAuthHandler.1
            @Override // com.ultrabar.hub.common.dialog.AutoDismissDialog.OnTimerListener
            public void onTick(long j) {
                TokenAuthHandler.this.mDialog.setCancelText(String.format("%s(%s)", string2, Long.valueOf(j / 1000)));
            }

            @Override // com.ultrabar.hub.common.dialog.AutoDismissDialog.OnTimerListener
            public void onDismiss(boolean z) {
                TokenAuthHandler.this.reject(channelHandlerContext, str);
                TokenAuthHandler.this.mDialog = null;
            }
        });
    }

    /* JADX INFO: renamed from: lambda$authenticate$1$com-ultrabar-hub-server-tcp-handler-TokenAuthHandler, reason: not valid java name */
    /* synthetic */ void m263lambda$authenticate$1$comultrabarhubservertcphandlerTokenAuthHandler(ChannelHandlerContext channelHandlerContext, String str, String str2, String str3, ConfirmDialog confirmDialog, Boolean bool) {
        createOrReject(channelHandlerContext, str, str2, str3, bool);
    }

    /* JADX INFO: Access modifiers changed from: private */
    public void reject(ChannelHandlerContext channelHandlerContext, String str) {
        reject(channelHandlerContext, str, "denied");
        ConnectManager.getInstance().removeConnection(ConnectionFactory.getClientID(ConnectionFactory.ConnectType.TCP, channelHandlerContext));
    }

    private Connection getOrCreateConnection(ChannelHandlerContext channelHandlerContext, String str) {
        return ConnectionFactory.getOrCreateConnection(channelHandlerContext, ConnectionFactory.ConnectType.TCP, str);
    }

    private void createOrReject(ChannelHandlerContext channelHandlerContext, String str, String str2, String str3, Boolean bool) {
        if (bool.booleanValue()) {
            createToken(channelHandlerContext, str, str2, str3);
        } else {
            reject(channelHandlerContext, str);
        }
    }

    private void createToken(ChannelHandlerContext channelHandlerContext, String str, String str2, String str3) {
        String strGenerateToken = generateToken(str2, ((InetSocketAddress) channelHandlerContext.channel().remoteAddress()).getAddress().getHostAddress(), str3);
        if (strGenerateToken == null || strGenerateToken.isEmpty()) {
            fail(channelHandlerContext, str, 101);
            return;
        }
        writeToken(channelHandlerContext, str, strGenerateToken);
        remove(channelHandlerContext);
        onNewConnect(channelHandlerContext);
    }

    private void writeToken(ChannelHandlerContext channelHandlerContext, String str, String str2) {
        writeAndFlush(channelHandlerContext, success(str, 101, create(str2)));
    }

    private Map<String, Object> create(String str) {
        HashMap map = new HashMap();
        map.put("state", Integer.valueOf(str == null ? 0 : 1));
        if (str != null) {
            map.put("token", str);
        }
        return map;
    }

    private String findTokenByClientId(final String str) {
        FindUtils.FindData findDataFindOne = FindUtils.findOne(((Config) PrefsHelper.getInstance().getObject(Config.class)).getAuthorizationCodes(), new Predicate() { // from class: com.ultrabar.hub.server.tcp.handler.TokenAuthHandler$$ExternalSyntheticLambda3
            @Override // java.util.function.Predicate
            public final boolean test(Object obj) {
                return str.equals(((AuthorizationCode) obj).getClientId());
            }
        });
        if (findDataFindOne == null) {
            return null;
        }
        return ((AuthorizationCode) findDataFindOne.getData()).getCode();
    }

    private String generateToken(String str, String str2, String str3) {
        String strFindTokenByClientId = findTokenByClientId(str);
        if (strFindTokenByClientId != null && !strFindTokenByClientId.isEmpty()) {
            return strFindTokenByClientId;
        }
        String string = UUID.randomUUID().toString();
        final AuthorizationCode authorizationCode = new AuthorizationCode();
        authorizationCode.setIp(str2);
        authorizationCode.setCode(string);
        authorizationCode.setName(str3);
        authorizationCode.setClientId(str);
        authorizationCode.setCreate(LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss")));
        if (!PrefsHelper.getInstance().update(new Consumer<Config>() { // from class: com.ultrabar.hub.server.tcp.handler.TokenAuthHandler.2
            @Override // java.util.function.Consumer
            public void accept(Config config) {
                List<AuthorizationCode> authorizationCodes = config.getAuthorizationCodes();
                authorizationCodes.add(authorizationCode);
                config.setAuthorizationCodes(authorizationCodes);
            }
        })) {
            return null;
        }
        SingleEventSource.getIns().triggerEvent(new AuthTokenEvent(string));
        return string;
    }

    private void authOk(ChannelHandlerContext channelHandlerContext, String str) {
        writeAndFlush(channelHandlerContext, success(str, 100, "auth_ok"));
        remove(channelHandlerContext);
        onNewConnect(channelHandlerContext);
    }

    private void remove(ChannelHandlerContext channelHandlerContext) {
        try {
            channelHandlerContext.pipeline().remove(this);
        } catch (Exception e) {
            e.printStackTrace();
        }
    }

    private void onNewConnect(ChannelHandlerContext channelHandlerContext) {
        try {
            super.channelActive(channelHandlerContext);
        } catch (Exception e) {
            e.printStackTrace();
        }
        getOrCreateConnection(channelHandlerContext, "onNewConnect");
    }

    private void authenticatePending(ChannelHandlerContext channelHandlerContext, String str) {
        writeAndFlush(channelHandlerContext, success(str, 101, create(null)));
        BusinessProcessor.getInstance().triggerEvent(new SoundEvent("key_alert"));
    }

    private String getAddressInfo(ChannelHandlerContext channelHandlerContext) {
        InetSocketAddress inetSocketAddress = (InetSocketAddress) channelHandlerContext.channel().remoteAddress();
        return String.format(Locale.US, "%s:%d", inetSocketAddress.getAddress().getHostAddress(), Integer.valueOf(inetSocketAddress.getPort()));
    }

    /* JADX INFO: Access modifiers changed from: protected */
    @Override // io.netty.channel.SimpleChannelInboundHandler
    public void channelRead0(ChannelHandlerContext channelHandlerContext, String str) {
        if (this.dev) {
            remove(channelHandlerContext);
        } else {
            channelRead0V1(channelHandlerContext, str);
        }
    }

    private void channelRead0V1(ChannelHandlerContext channelHandlerContext, String str) {
        try {
            JSONObject object = JSONObject.parseObject(str);
            int iIntValue = object.getInteger("act").intValue();
            if (iIntValue == 100) {
                isValid(channelHandlerContext, object);
            } else if (iIntValue != 101) {
                LogUtils.w(TAG, "未知消息直接断开");
                channelHandlerContext.close();
            } else {
                authenticate(channelHandlerContext, object);
            }
        } catch (JSONException unused) {
            LogUtils.w(TAG, "格式错误连接关闭");
            channelHandlerContext.close();
        } catch (Throwable th) {
            th.printStackTrace();
        }
    }
}