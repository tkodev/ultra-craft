package com.ultrabar.hub.server.tcp.processor;

import com.alibaba.fastjson.JSONObject;
import com.ultrabar.event.Event;
import com.ultrabar.hub.common.bean.KeyboardBean;
import com.ultrabar.hub.common.utils.HeartbeatMonitor;
import com.ultrabar.hub.connect.Connection;
import com.ultrabar.hub.connect.manager.AsyncMessageManager;
import com.ultrabar.hub.connect.manager.ConnectManager;
import com.ultrabar.hub.integration.core.Integration;
import com.ultrabar.hub.integration.manager.IntegrationManager;
import com.ultrabar.hub.server.tcp.interceptor.MessageInterceptorChain;
import com.ultrabar.hub.server.tcp.interceptor.impl.HaConfigInterceptor;
import com.ultrabar.openapi.bean.AckMessage;
import com.ultrabar.openapi.bean.DataFlow;
import com.ultrabar.openapi.bean.IntegratedMessage;
import com.ultrabar.openapi.bean.SysEvent;
import com.ultrabar.openapi.enums.SysCommand;
import com.ultrabar.openapi.enums.Target;
import com.ultrabar.openapi.utils.IntIdGenerator;
import com.ultrabar.protocol.ParseComplete;
import com.ultrabar.protocol.ProtocolBuild;
import com.ultrabar.transparent.IResultCallback;
import com.ultrabar.transparent.MessageBridgeServer;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.function.BiConsumer;
import quantum.link.local.HidKeyboardOut;
import xilef.util.base.LogUtils;

/* JADX INFO: loaded from: classes.dex */
public class BusinessProcessor implements MessageBridgeServer.MessageReceivedListener {
    public static final int LONG_PRESS_DOWN = 10;
    public static final int LONG_PRESS_HEARTBEAT = 11;
    public static final int LONG_PRESS_RELASE = 12;
    private static final String TAG = "BusinessProcessor";
    public static final int TAP = 1;
    private final MessageInterceptorChain chain;
    private final ExecutorService executorService;
    private final IntIdGenerator intIdGenerator;
    private HeartbeatMonitor keyboardMonitor;
    private final ParseComplete mParse;
    private final MessageBridgeServer mServer;
    private final AsyncMessageManager msgAck;

    /* synthetic */ BusinessProcessor(AnonymousClass1 anonymousClass1) {
        this();
    }

    private BusinessProcessor() {
        this.msgAck = new AsyncMessageManager();
        this.executorService = Executors.newFixedThreadPool(30);
        this.mParse = new AnonymousClass1();
        this.mServer = new MessageBridgeServer(this);
        this.intIdGenerator = new IntIdGenerator(0);
        MessageInterceptorChain messageInterceptorChain = new MessageInterceptorChain();
        this.chain = messageInterceptorChain;
        messageInterceptorChain.addInterceptor(new HaConfigInterceptor());
    }

    private static class BusinessProcessorHolder {
        private static final BusinessProcessor INSTANT = new BusinessProcessor(null);

        private BusinessProcessorHolder() {
        }
    }

    public static BusinessProcessor getInstance() {
        return BusinessProcessorHolder.INSTANT;
    }

    public MessageBridgeServer getMessageBridge() {
        return this.mServer;
    }

    /* JADX INFO: Access modifiers changed from: private */
    public void onReceived(int i, short s, byte[] bArr) {
        try {
            if (this.msgAck.ackMessageSuccess(i, bArr)) {
                return;
            }
            if (s == SysCommand.DATA_FLOW.getCmd()) {
                onDataFlow(i, s, bArr);
            } else if (s == SysCommand.CLIENT_ACK_MESSAGE.getCmd()) {
                AckMessage ackMessage = (AckMessage) JSONObject.parseObject(new String(bArr), AckMessage.class);
                callIntegrationOnReceive(Integer.valueOf(i), ackMessage.getIntegratedId(), ackMessage);
            }
        } catch (Exception e) {
            e.printStackTrace();
        }
    }

    /* JADX INFO: renamed from: com.ultrabar.hub.server.tcp.processor.BusinessProcessor$1, reason: invalid class name */
    class AnonymousClass1 implements ParseComplete {
        AnonymousClass1() {
        }

        /* JADX INFO: renamed from: lambda$onComplete$0$com-ultrabar-hub-server-tcp-processor-BusinessProcessor$1, reason: not valid java name */
        /* synthetic */ void m265lambda$onComplete$0$comultrabarhubservertcpprocessorBusinessProcessor$1(int i, short s, byte[] bArr) {
            BusinessProcessor.this.onReceived(i, s, bArr);
        }

        @Override // com.ultrabar.protocol.ParseComplete
        public void onComplete(final int i, final short s, final byte[] bArr) {
            BusinessProcessor.this.executorService.submit(new Runnable() { // from class: com.ultrabar.hub.server.tcp.processor.BusinessProcessor$1$$ExternalSyntheticLambda0
                @Override // java.lang.Runnable
                public final void run() {
                    this.f$0.m265lambda$onComplete$0$comultrabarhubservertcpprocessorBusinessProcessor$1(i, s, bArr);
                }
            });
        }
    }

    @Override // com.ultrabar.transparent.MessageBridgeServer.MessageReceivedListener
    public void onMessageReceived(byte[] bArr, IResultCallback iResultCallback) {
        ProtocolBuild.parse(bArr, this.mParse);
    }

    private void callIntegrationOnReceive(Integer num, String str, Object obj) {
        Integration integration = IntegrationManager.getInstance().getIntegration(str, Integration.class);
        if (integration == null) {
            LogUtils.w(TAG, "集成:%s 不存在", str);
        } else {
            integration.onReceive(num, obj);
        }
    }

    private void sendKeyCode(int i, short s, DataFlow dataFlow) {
        KeyboardBean keyboardBean = (KeyboardBean) dataFlow.parseObj(KeyboardBean.class);
        if (keyboardBean.getType() == 1) {
            keyboardOut().tapKeys(keyboardBean.getKeys());
            return;
        }
        if (keyboardBean.getType() == 10) {
            HeartbeatMonitor heartbeatMonitor = new HeartbeatMonitor(2500L, new HeartbeatMonitor.OnHeartbeatTimeoutListener() { // from class: com.ultrabar.hub.server.tcp.processor.BusinessProcessor.2
                @Override // com.ultrabar.hub.common.utils.HeartbeatMonitor.OnHeartbeatTimeoutListener
                public void onTimeout() {
                    if (BusinessProcessor.this.keyboardMonitor != null) {
                        BusinessProcessor.this.keyboardMonitor.stop();
                    }
                    BusinessProcessor.this.keyboardOut().releaseAll();
                }
            });
            this.keyboardMonitor = heartbeatMonitor;
            heartbeatMonitor.start();
            keyboardOut().sendKeys(keyboardBean.getKeys());
            return;
        }
        if (keyboardBean.getType() == 11) {
            HeartbeatMonitor heartbeatMonitor2 = this.keyboardMonitor;
            if (heartbeatMonitor2 != null) {
                heartbeatMonitor2.onHeartbeatReceived();
                return;
            }
            return;
        }
        HeartbeatMonitor heartbeatMonitor3 = this.keyboardMonitor;
        if (heartbeatMonitor3 != null) {
            heartbeatMonitor3.stop();
        }
        keyboardOut().releaseAll();
    }

    /* JADX INFO: Access modifiers changed from: private */
    public HidKeyboardOut keyboardOut() {
        return HidKeyboardOut.getInstance();
    }

    private void onDataFlow(int i, short s, byte[] bArr) {
        String str = new String(bArr, StandardCharsets.UTF_8);
        DataFlow dataFlow = (DataFlow) JSONObject.parseObject(str, DataFlow.class);
        if (dataFlow.getTarget() == Target.TCP_CLIENT) {
            ConnectManager.getInstance().broadcast((String) dataFlow.getData());
            return;
        }
        if (dataFlow.getTarget() == Target.KEYBOARD) {
            sendKeyCode(i, s, dataFlow);
            return;
        }
        if (dataFlow.getTarget() == Target.INTEGRATION) {
            IntegratedMessage integratedMessage = (IntegratedMessage) dataFlow.parseObj(IntegratedMessage.class);
            callIntegrationOnReceive(Integer.valueOf(i), integratedMessage.getIntegratedId(), integratedMessage);
        } else {
            if (dataFlow.getTarget() == Target.CLIENT_REPLY) {
                IntegratedMessage integratedMessage2 = (IntegratedMessage) dataFlow.parseObj(IntegratedMessage.class);
                String str2 = (String) integratedMessage2.getPayload();
                ackConfirmation(AckMessage.success().msgId(Integer.valueOf(i)).payload("ok").integratedId(integratedMessage2.getIntegratedId()).build());
                ConnectManager.getInstance().broadcast(str2);
                return;
            }
            ConnectManager.getInstance().broadcast(str);
        }
    }

    public void process(String str, final Connection connection) {
        this.chain.dispatch(str);
        Integer numGeneratorId = this.intIdGenerator.generatorId();
        try {
            this.msgAck.registerMessage(numGeneratorId.intValue(), 10L, TimeUnit.SECONDS).whenComplete(new BiConsumer() { // from class: com.ultrabar.hub.server.tcp.processor.BusinessProcessor$$ExternalSyntheticLambda0
                @Override // java.util.function.BiConsumer
                public final void accept(Object obj, Object obj2) {
                    BusinessProcessor.lambda$process$0(connection, (AsyncMessageManager.AckMessage) obj, (Throwable) obj2);
                }
            });
            send(numGeneratorId.intValue(), SysCommand.TCP_REQUEST.getCmd(), str);
        } catch (Exception e) {
            this.msgAck.ackMessageFailure(numGeneratorId.intValue(), "发送失败: " + e.getMessage());
        }
    }

    static /* synthetic */ void lambda$process$0(Connection connection, AsyncMessageManager.AckMessage ackMessage, Throwable th) {
        if (th != null) {
            LogUtils.d(TAG, "消息异常:%s", th.getMessage());
        } else if (ackMessage.isSuccess()) {
            connection.send((byte[]) ackMessage.getData());
        }
    }

    private void send(int i, short s, String str) {
        this.mServer.send(ProtocolBuild.buildRequest(i, s, str.getBytes(StandardCharsets.UTF_8)));
    }

    public void triggerEvent(Event event) {
        try {
            send(this.intIdGenerator.generatorId().intValue(), SysCommand.SYS_EVENT.getCmd(), new SysEvent(event).toJSon());
        } catch (Exception e) {
            e.printStackTrace();
        }
    }

    public void reportIntegrated(String str) {
        send(this.intIdGenerator.generatorId().intValue(), SysCommand.INTEGRATED_REPORT.getCmd(), str);
    }

    public void ackConfirmation(AckMessage ackMessage) {
        send(this.intIdGenerator.generatorId().intValue(), SysCommand.INTEGRATED_ACK_MESSAGE.getCmd(), JSONObject.toJSONString(ackMessage));
    }
}