package com.ultrabar.hub.server.tcp;

import com.ultrabar.hub.common.StaticContext;
import com.ultrabar.hub.common.utils.Constants;
import com.ultrabar.hub.connect.factory.ConnectionFactory;
import com.ultrabar.hub.server.tcp.handler.HeartbeatHandler;
import com.ultrabar.hub.server.tcp.handler.TokenAuthHandler;
import com.ultrabar.hub.server.tcp.processor.BusinessProcessor;
import io.netty.bootstrap.ServerBootstrap;
import io.netty.channel.ChannelHandlerContext;
import io.netty.channel.ChannelOption;
import io.netty.channel.ChannelPipeline;
import io.netty.channel.EventLoopGroup;
import io.netty.channel.SimpleChannelInboundHandler;
import io.netty.channel.nio.NioEventLoopGroup;
import io.netty.channel.socket.SocketChannel;
import io.netty.channel.socket.nio.NioServerSocketChannel;
import io.netty.handler.codec.LineBasedFrameDecoder;
import io.netty.handler.codec.string.LineEncoder;
import io.netty.handler.codec.string.StringDecoder;
import io.netty.handler.ssl.SslContext;
import io.netty.handler.ssl.SslContextBuilder;
import io.netty.handler.ssl.SslProtocols;
import io.netty.handler.timeout.IdleStateHandler;
import io.netty.util.CharsetUtil;
import io.netty.util.concurrent.DefaultEventExecutorGroup;
import io.netty.util.concurrent.EventExecutorGroup;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;
import xilef.util.base.LogUtils;

/* JADX INFO: loaded from: classes.dex */
public class NettyServer {
    private static final boolean DEV = false;
    private static final String TAG = "LanUserService";
    private Thread mLaunchThread;
    private static final NettyServer LAN_USER_SERVICE = new NettyServer();
    private static final EventExecutorGroup EXECUTOR_GROUP = new DefaultEventExecutorGroup(8);
    private Boolean mIsStart = false;
    private final ServerBootstrap mBootstrap = new ServerBootstrap();
    private final NioEventLoopGroup mLoopGroup = new NioEventLoopGroup(1);

    public static NettyServer getInstance() {
        return LAN_USER_SERVICE;
    }

    private NettyServer() {
    }

    public synchronized void onStart(final Consumer<Boolean> consumer) {
        if (this.mLaunchThread != null) {
            return;
        }
        Thread thread = new Thread() { // from class: com.ultrabar.hub.server.tcp.NettyServer.1
            @Override // java.lang.Thread, java.lang.Runnable
            public void run() {
                try {
                    NettyServer.this.mBootstrap.group((EventLoopGroup) NettyServer.this.mLoopGroup).channel(NioServerSocketChannel.class).option(ChannelOption.SO_REUSEADDR, true).childOption(ChannelOption.TCP_NODELAY, true).childOption(ChannelOption.SO_KEEPALIVE, true).childHandler(new ChannelInitializer(NettyServer.this.getSslContext()));
                    if (NettyServer.this.mBootstrap.bind(Constants.TCP_COMMUNICATION_PORT).sync().isSuccess()) {
                        NettyServer.this.mIsStart = true;
                    } else {
                        LogUtils.e("server", "tcp server start fail");
                        NettyServer.this.mIsStart = false;
                    }
                    consumer.accept(NettyServer.this.mIsStart);
                } catch (Exception e) {
                    LogUtils.e(e);
                }
            }
        };
        this.mLaunchThread = thread;
        thread.start();
    }

    /* JADX INFO: Access modifiers changed from: private */
    public SslContext getSslContext() {
        try {
            return SslContextBuilder.forServer(StaticContext._this().getResources().getAssets().open("ssl/server.crt"), StaticContext._this().getResources().getAssets().open("ssl/server.key")).protocols(SslProtocols.TLS_v1_3).build();
        } catch (Exception e) {
            e.printStackTrace();
            return null;
        }
    }

    private Boolean isStarted() {
        return this.mIsStart;
    }

    public void onStop() {
        if (isStarted().booleanValue()) {
            this.mLoopGroup.shutdownGracefully();
        }
    }

    private static class ChannelInitializer extends io.netty.channel.ChannelInitializer<SocketChannel> {
        private final SslContext mSslCtx;

        public ChannelInitializer(SslContext sslContext) {
            this.mSslCtx = sslContext;
        }

        /* JADX INFO: Access modifiers changed from: protected */
        @Override // io.netty.channel.ChannelInitializer
        public void initChannel(SocketChannel socketChannel) {
            ChannelPipeline channelPipelinePipeline = socketChannel.pipeline();
            SslContext sslContext = this.mSslCtx;
            if (sslContext != null) {
                channelPipelinePipeline.addLast(sslContext.newHandler(socketChannel.alloc()));
            }
            channelPipelinePipeline.addLast(new IdleStateHandler(30L, 40L, 60L, TimeUnit.SECONDS));
            channelPipelinePipeline.addLast(new LineBasedFrameDecoder(1048576));
            channelPipelinePipeline.addLast(new StringDecoder(CharsetUtil.UTF_8));
            channelPipelinePipeline.addLast(new LineEncoder(CharsetUtil.UTF_8));
            channelPipelinePipeline.addLast(new TokenAuthHandler(false));
            channelPipelinePipeline.addLast(NettyServer.EXECUTOR_GROUP, "ChannelHandler", new ChannelHandler());
            channelPipelinePipeline.addLast(new HeartbeatHandler());
        }
    }

    private static class ChannelHandler extends SimpleChannelInboundHandler<String> {
        private ChannelHandler() {
        }

        /* JADX INFO: Access modifiers changed from: protected */
        @Override // io.netty.channel.SimpleChannelInboundHandler
        public void channelRead0(ChannelHandlerContext channelHandlerContext, String str) throws Exception {
            if (str.trim().isEmpty()) {
                return;
            }
            try {
                LogUtils.d(NettyServer.TAG, "接收到数据:%s,ip:%s", Integer.valueOf(str.length()), channelHandlerContext.channel().remoteAddress());
            } catch (Exception e) {
                e.printStackTrace();
            }
            BusinessProcessor.getInstance().process(str, ConnectionFactory.getOrCreateConnection(channelHandlerContext, ConnectionFactory.ConnectType.TCP, "channelRead0"));
        }
    }
}