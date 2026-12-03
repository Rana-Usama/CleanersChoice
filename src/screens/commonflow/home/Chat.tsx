import {
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  TextInput,
  Keyboard,
  StatusBar,
  ImageBackground,
  Platform,
  ActivityIndicator,
  Linking,
} from 'react-native';
import React, {useCallback, useEffect, useState} from 'react';
import {
  GiftedChat,
  InputToolbar,
  IMessage,
} from 'react-native-gifted-chat';
import firestore from '@react-native-firebase/firestore';
import storage from '@react-native-firebase/storage';
import {RFPercentage} from 'react-native-responsive-fontsize';
import {Colors, Fonts, IMAGES} from '../../../constants/Themes';
import AntDesign from 'react-native-vector-icons/AntDesign';
import Feather from 'react-native-vector-icons/Feather';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import {useFocusEffect} from '@react-navigation/native';
import ReactNativeBlobUtil from 'react-native-blob-util';
import ImageView from 'react-native-image-viewing';
import PdfIcon from '../../../assets/svg/pdfIcon';
import CancelIcon from '../../../assets/svg/CrossIcon';
import AttachmentPickerCard from '../../../components/chat/AttachmentPickerCard';
import {useAttachmentPicker} from '../../../hooks/useAttachmentPicker';
import GalleryPermissionSheet from '../../../components/GalleryPermissionSheet';
import {useAppAlert} from '../../../components/AlertProvider';
import {
  PendingAttachment,
  ChatAttachment,
} from '../../../types/chat';
import ChatTextBubble from '../../../components/chat/ChatTextBubble';
import ChatDocumentBubble from '../../../components/chat/ChatDocumentBubble';
import ChatImageBubble from '../../../components/chat/ChatImageBubble';
import ChatDaySeparator from '../../../components/chat/ChatDaySeparator';
import {formatTime, formatFileSize} from '../../../components/chat/chatStyles';
import {getAvatarInitials} from '../../../utils/avatarInitials';

/** Messages per page. The listener's limit grows by this on "load earlier". */
const MESSAGE_PAGE_SIZE = 50;

const Chat = ({navigation, route}: any) => {
  const [messages, setMessages] = useState<IMessage[]>([]);
  const [messageLimit, setMessageLimit] = useState(MESSAGE_PAGE_SIZE);
  const [hasEarlier, setHasEarlier] = useState(false);
  const [isLoadingEarlier, setIsLoadingEarlier] = useState(false);
  const {showAlert} = useAppAlert();

  const {
    chatId,
    senderId,
    senderName,
    receiver,
    receiverName,
    receiverProfile,
    senderProfile,
    fcmToken,
  } = route.params;

  const [message, setMessage] = useState('');
  const [pendingAttachment, setPendingAttachment] =
    useState<PendingAttachment | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [downloadedAttachments, setDownloadedAttachments] = useState<Set<string>>(new Set());
  const [viewingImage, setViewingImage] = useState<string | null>(null);
  const [showAttachPicker, setShowAttachPicker] = useState(false);
  const [resolvedReceiverId, setResolvedReceiverId] = useState(
    receiver || '',
  );
  const [resolvedReceiverRole, setResolvedReceiverRole] = useState('');
  const receiverInitials = getAvatarInitials(receiverName);

  const {
    handlePickDocument,
    handlePickImage,
    isGalleryPermissionSheetVisible,
    closeGalleryPermissionSheet,
  } = useAttachmentPicker({onAttachmentSelected: setPendingAttachment});

  // Check if attachment files already exist in cache
  const checkIfDownloaded = useCallback(async (fileName: string, messageId: string) => {
    try {
      const {dirs} = ReactNativeBlobUtil.fs;
      const filePath = `${dirs.CacheDir}/${sanitizeFileName(fileName)}`;
      const exists = await ReactNativeBlobUtil.fs.exists(filePath);
      if (exists) {
        setDownloadedAttachments(prev => {
          if (prev.has(messageId)) return prev;
          const next = new Set(prev);
          next.add(messageId);
          return next;
        });
      }
    } catch {}
  }, []);

  useEffect(() => {
    let isMounted = true;

    const resolveReceiverFromParticipants = async () => {
      if (receiver) {
        setResolvedReceiverId(receiver);
      }

      try {
        const chatDoc = await firestore().collection('Chats').doc(chatId).get();
        const participants = (chatDoc.data()?.participants || []) as string[];
        const otherParticipant = participants.find(
          participantId => participantId && participantId !== senderId,
        );

        if (otherParticipant && isMounted) {
          setResolvedReceiverId(otherParticipant);
        }
      } catch {}
    };

    resolveReceiverFromParticipants();

    return () => {
      isMounted = false;
    };
  }, [chatId, senderId, receiver]);

  useEffect(() => {
    const targetReceiverId = resolvedReceiverId || receiver;
    if (!targetReceiverId) {
      setResolvedReceiverRole('');
      return;
    }

    const unsubscribe = firestore()
      .collection('Users')
      .doc(targetReceiverId)
      .onSnapshot(
        userDoc => {
          const role = (userDoc?.data()?.role || '').toLowerCase();
          setResolvedReceiverRole(role);
        },
        error => {
          console.log('[Chat] receiver role listener failed:', error);
        },
      );

    return () => unsubscribe();
  }, [resolvedReceiverId, receiver]);

  // Reset paging when switching to a different conversation.
  useEffect(() => {
    setMessageLimit(MESSAGE_PAGE_SIZE);
    setHasEarlier(false);
    setIsLoadingEarlier(false);
  }, [chatId]);

  // Fetch messages — newest `messageLimit` only. Loading earlier grows the
  // limit; already-seen docs come back from the local cache, so only the new
  // page is read from the server, and the thread stays realtime.
  useEffect(() => {
    const unsubscribe = firestore()
      .collection('Chats')
      .doc(chatId)
      .collection('Messages')
      .orderBy('timestamp', 'desc')
      .limit(messageLimit)
      .onSnapshot(
        snapshot => {
        // RNFirebase calls onNext with a null snapshot if the listener errors
        // without an error callback — never assume it's populated.
        if (!snapshot) return;
        // A cache-only snapshot after growing the limit may hold just the old
        // page — don't conclude "no more history" until the server answers.
        if (!snapshot.metadata.fromCache) {
          setHasEarlier(snapshot.size >= messageLimit);
          setIsLoadingEarlier(false);
        }
        const newMessages = snapshot.docs.map(doc => {
          const data = doc.data();
          const msg: any = {
            _id: doc.id,
            text: data.text || '',
            createdAt: data.timestamp?.toDate() || new Date(),
            user: {
              _id: data.senderId,
              name: data.senderName,
            },
          };
          if (data.type === 'attachment' && data.attachment) {
            msg.attachment = data.attachment;
            msg.messageType = 'attachment';
          }
          return msg;
        });

        setMessages(GiftedChat.append([], newMessages).filter(Boolean));
        },
        error => {
          // e.g. permission-denied on a brand-new chat whose parent doc
          // doesn't exist yet. Log and keep the screen usable.
          console.log('[Chat] messages listener failed:', chatId, error);
          setIsLoadingEarlier(false);
        },
      );

    return () => unsubscribe();
  }, [chatId, messageLimit]);

  const handleLoadEarlier = useCallback(() => {
    if (isLoadingEarlier || !hasEarlier) return;
    setIsLoadingEarlier(true);
    setMessageLimit(limit => limit + MESSAGE_PAGE_SIZE);
  }, [isLoadingEarlier, hasEarlier]);

  const sanitizeFileName = (name: string): string => {
    return name
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .replace(/_{2,}/g, '_')
      .slice(0, 100);
  };

  const handleAttachPress = () => {
    Keyboard.dismiss();
    setShowAttachPicker(true);
  };

  const uploadAttachment = async (
    attachment: PendingAttachment,
  ): Promise<ChatAttachment> => {
    const safeName = sanitizeFileName(attachment.name);
    const storagePath = `chat-attachments/${chatId}/${Date.now()}_${safeName}`;
    const ref = storage().ref(storagePath);

    const task = ref.putFile(attachment.uri, {
      contentType: attachment.mimeType,
    });

    task.on('state_changed', snapshot => {
      const progress = Math.round(
        (snapshot.bytesTransferred / snapshot.totalBytes) * 100,
      );
      setUploadProgress(progress);
    });

    await task;
    const downloadUrl = await ref.getDownloadURL();
    setUploadProgress(null);

    return {
      url: downloadUrl,
      name: attachment.name,
      mimeType: attachment.mimeType,
      size: attachment.size,
    };
  };

  const handleOpenAttachment = async (url: string, fileName: string, mimeType: string, messageId?: string) => {
    try {
      // For images, just view in full screen
      if (mimeType.startsWith('image/')) {
        setViewingImage(url);
        if (messageId) {
          setDownloadedAttachments(prev => new Set(prev).add(messageId));
        }
        return;
      }

      const {dirs} = ReactNativeBlobUtil.fs;
      const filePath = `${dirs.CacheDir}/${sanitizeFileName(fileName)}`;

      const res = await ReactNativeBlobUtil.config({
        fileCache: true,
        path: filePath,
      }).fetch('GET', url);

      if (Platform.OS === 'ios') {
        ReactNativeBlobUtil.ios.openDocument(res.path());
      } else {
        ReactNativeBlobUtil.android.actionViewIntent(
          res.path(),
          mimeType,
        );
      }
      if (messageId) {
        setDownloadedAttachments(prev => new Set(prev).add(messageId));
      }
    } catch {
      // Fallback: open in browser
      Linking.openURL(url).catch(() =>
        showAlert({
          title: 'Error',
          message: 'Unable to open this file.',
          variant: 'error',
        }),
      );
    }
  };

  const handleDownloadAttachment = async (url: string, fileName: string, mimeType: string, messageId?: string) => {
    try {
      const safeName = sanitizeFileName(fileName);
      const {dirs} = ReactNativeBlobUtil.fs;
      const downloadDir = Platform.OS === 'ios'
        ? dirs.DocumentDir
        : dirs.DownloadDir;
      const filePath = `${downloadDir}/${safeName}`;

      const res = await ReactNativeBlobUtil.config({
        fileCache: false,
        path: filePath,
        addAndroidDownloads: Platform.OS === 'android'
          ? {
              useDownloadManager: true,
              notification: true,
              title: fileName,
              description: 'Downloading file...',
              mime: mimeType,
              path: filePath,
            }
          : undefined,
      }).fetch('GET', url);

      if (messageId) {
        setDownloadedAttachments(prev => new Set(prev).add(messageId));
      }

      if (Platform.OS === 'ios') {
        ReactNativeBlobUtil.ios.openDocument(res.path());
      }
    } catch {
      showAlert({
        title: 'Download Failed',
        message: 'Unable to download this file. Please try again.',
        variant: 'error',
      });
    }
  };

  // Send Message (text or attachment)
  const onSend = useCallback(
    (messagesToSend: IMessage[] = []) => {
      const resolvedRecipientId = resolvedReceiverId || receiver;
      if (!resolvedRecipientId) {
        return;
      }

      const msg = messagesToSend[0];
      const textContent = msg?.text?.trim() || '';
      const attachmentSnapshot = pendingAttachment;
      const hasText = !!textContent;
      const hasAttachment = !!attachmentSnapshot;

      if (!hasText && !hasAttachment) return;

      const timestamp = new Date();
      const optimisticId = `${Date.now()}`;

      // Immediately show message & clear input
      const optimisticMessage: any = {
        _id: optimisticId,
        text: textContent || (hasAttachment ? attachmentSnapshot!.name : ''),
        createdAt: timestamp,
        user: {_id: senderId, name: senderName, avatar: senderProfile},
      };
      if (hasAttachment) {
        optimisticMessage.attachment = {
          url: attachmentSnapshot!.uri,
          name: attachmentSnapshot!.name,
          mimeType: attachmentSnapshot!.mimeType,
          size: attachmentSnapshot!.size,
        };
        optimisticMessage.messageType = 'attachment';
      }
      setMessages(prev => GiftedChat.append(prev, [optimisticMessage]));
      setMessage('');
      setPendingAttachment(null);

      // Upload & persist in background
      (async () => {
        try {
          let attachmentData: ChatAttachment | undefined;
          if (attachmentSnapshot) {
            try {
              attachmentData = await uploadAttachment(attachmentSnapshot);
            } catch {
              showAlert({
                title: 'Upload Failed',
                message:
                  'Failed to upload attachment. Please check your connection and try again.',
                variant: 'error',
              });
              return;
            }
          }

          const isAttachment = !!attachmentData;
          const displayText = textContent || (isAttachment ? attachmentData!.name : '');

          // Update optimistic message with real URL if attachment
          if (isAttachment) {
            setMessages(prev =>
              prev.map(m =>
                m._id === optimisticId
                  ? {...m, attachment: attachmentData, text: displayText}
                  : m,
              ),
            );
          }

          const firestoreMessage: any = {
            text: displayText,
            timestamp,
            senderId,
            senderName,
            unread: true,
            chatId,
            receiver: resolvedRecipientId,
            type: isAttachment ? 'attachment' : 'text',
          };
          if (isAttachment) {
            firestoreMessage.attachment = attachmentData;
          }

          const chatRef = firestore().collection('Chats').doc(chatId);
          await chatRef.collection('Messages').add(firestoreMessage);
          await chatRef.set(
            {
              lastMessage: firestoreMessage,
              lastMessageTimestamp: timestamp,
              participants: [senderId, resolvedRecipientId],
            },
            {merge: true},
          );

          const pushBody = isAttachment
            ? textContent
              ? `📎 ${attachmentData!.name}: ${textContent}`
              : attachmentData!.mimeType.startsWith('image/')
                ? ` Sent a photo`
                : ` Sent a document: ${attachmentData!.name}`
            : textContent;
          await sendPushNotification(pushBody);
        } catch {
          // silently fail background sync
        }
      })();
    },
    [chatId, senderId, senderName, receiver, resolvedReceiverId, senderProfile, pendingAttachment, showAlert],
  );

  // Mark message as read
  useFocusEffect(
    useCallback(() => {
      const markLastMessageAsRead = async () => {
        try {
          const chatRef = firestore().collection('Chats').doc(chatId);
          const chatDoc = await chatRef.get();
          const lastMessage = chatDoc.data()?.lastMessage;
          if (lastMessage?.receiver === senderId && lastMessage?.unread) {
            await chatRef.set(
              {
                lastMessage: {
                  ...lastMessage,
                  unread: false,
                },
              },
              {merge: true},
            );
          }
        } catch (error) {}
      };

      markLastMessageAsRead();
    }, [chatId, senderId]),
  );

  // Push Notifications
  const sendPushNotification = async (message: any) => {
    try {
      const response = await fetch(
        'https://cleaners-choice-server.vercel.app/api/send-notification',
        {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            fcmToken: fcmToken,
            title: senderName,
            body: message,
            data: {screen: 'messages'},
          }),
        },
      );
      const contentType = response.headers.get('content-type');
      if (contentType && contentType.includes('application/json')) {
      } else {
      }
    } catch (err) {}
  };

  const handleOpenReceiverProfile = () => {
    const targetUserId = resolvedReceiverId || receiver;
    if (!targetUserId) {
      return;
    }

    if (resolvedReceiverRole === 'customer') {
      navigation.navigate('CustomerProfile', {
        customerId: targetUserId,
      });
      return;
    }

    navigation.navigate('CleanerProfile', {
      cleanerId: targetUserId,
    });
  };

  return (
    <>
      <View style={styles.screen}>
        <StatusBar
          barStyle={'dark-content'}
          translucent
          backgroundColor={Colors.background}
        />
        <View style={styles.profileContainer}>
          <View style={styles.inner}>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => navigation.goBack()}>
              <AntDesign
                name="arrowleft"
                size={RFPercentage(2.5)}
                color={Colors.placeholderColor}
              />
            </TouchableOpacity>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={handleOpenReceiverProfile}
              style={styles.receiverTapArea}>
              <View>
                {receiverProfile ? (
                  <>
                    <Image
                      source={{uri: receiverProfile}}
                      resizeMode="contain"
                      style={styles.profile}
                      borderRadius={RFPercentage(100)}
                    />
                  </>
                ) : (
                  <>
                    <View style={styles.noProfileContainer}>
                      <Text style={styles.noProfile}>{receiverInitials || '?'}</Text>
                    </View>
                  </>
                )}
              </View>

              <Text style={styles.receiverName}>
                {receiverName?.length > 20
                  ? `${receiverName.slice(0, 20)}...`
                  : receiverName}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
        <View style={styles.messageContainer}>
          <ImageBackground
            source={IMAGES.chat}
            resizeMode="cover"
            style={{flex: 1}}>
            <GiftedChat
              messages={messages}
              onSend={messages => onSend(messages)}
              loadEarlier={hasEarlier}
              isLoadingEarlier={isLoadingEarlier}
              onLoadEarlier={handleLoadEarlier}
              infiniteScroll
              user={{
                _id: senderId,
                name: senderName,
                avatar: senderProfile,
              }}
              listViewProps={{
                keyboardShouldPersistTaps: 'handled',
                keyboardDismissMode: 'on-drag',
                showsVerticalScrollIndicator: false,
              } as any}
              showAvatarForEveryMessage={true}
              renderDay={(dayProps: any) => {
                const {currentMessage, previousMessage} = dayProps;
                if (!currentMessage?.createdAt) return null;
                const currDate = currentMessage.createdAt instanceof Date
                  ? currentMessage.createdAt
                  : new Date(currentMessage.createdAt);
                if (previousMessage?.createdAt) {
                  const prevDate = previousMessage.createdAt instanceof Date
                    ? previousMessage.createdAt
                    : new Date(previousMessage.createdAt);
                  if (currDate.toDateString() === prevDate.toDateString())
                    return null;
                }
                return <ChatDaySeparator date={currDate} />;
              }}
              renderBubble={props => {
                const currentMsg = props.currentMessage as any;
                const isAttachmentMsg =
                  currentMsg?.messageType === 'attachment' &&
                  currentMsg?.attachment;
                const isRight = currentMsg?.user?._id === senderId;

                if (isAttachmentMsg) {
                  const att = currentMsg.attachment as ChatAttachment;
                  const msgText = currentMsg.text;
                  const hasText =
                    msgText &&
                    msgText.trim() &&
                    msgText.trim() !== att.name;
                  const isDownloaded = downloadedAttachments.has(
                    currentMsg._id,
                  );
                  const isImage = att.mimeType.startsWith('image/');
                  const time = formatTime(currentMsg.createdAt);

                  if (!isRight && !isDownloaded && !isImage) {
                    checkIfDownloaded(att.name, currentMsg._id);
                  }

                  if (isImage) {
                    return (
                      <ChatImageBubble
                        attachment={att}
                        isRight={isRight}
                        isDownloaded={isDownloaded}
                        time={time}
                        text={hasText ? msgText.trim() : undefined}
                        onPress={() =>
                          handleOpenAttachment(
                            att.url,
                            att.name,
                            att.mimeType,
                            currentMsg._id,
                          )
                        }
                        onDownload={() =>
                          handleDownloadAttachment(
                            att.url,
                            att.name,
                            att.mimeType,
                            currentMsg._id,
                          )
                        }
                      />
                    );
                  }

                  return (
                    <ChatDocumentBubble
                      attachment={att}
                      isRight={isRight}
                      time={time}
                      fileSize={formatFileSize(att.size)}
                      text={hasText ? msgText.trim() : undefined}
                      onPress={() =>
                        handleOpenAttachment(
                          att.url,
                          att.name,
                          att.mimeType,
                          currentMsg._id,
                        )
                      }
                      onDownload={() =>
                        handleDownloadAttachment(
                          att.url,
                          att.name,
                          att.mimeType,
                          currentMsg._id,
                        )
                      }
                    />
                  );
                }

                return <ChatTextBubble bubbleProps={props} />;
              }}
              renderInputToolbar={props => (
                <View
                  style={{
                    backgroundColor: Colors.offWhite,
                    width: '100%',
                    minHeight:
                      Platform.OS === 'ios'
                        ? RFPercentage(12)
                        : RFPercentage(9),
                    justifyContent: 'center',
                    maxHeight: RFPercentage(24),
                    paddingVertical: RFPercentage(2),
                  }}>
                  {/* Pending attachment preview */}
                  {pendingAttachment && (
                    <View style={styles.attachmentPreview}>
                      {pendingAttachment.mimeType.startsWith('image/') ? (
                        <Image
                          source={{uri: pendingAttachment.uri}}
                          style={styles.attachmentPreviewImage}
                          resizeMode="cover"
                        />
                      ) : (
                        <PdfIcon width={32} height={32} />
                      )}
                      <View style={styles.attachmentPreviewInfo}>
                        <Text
                          style={styles.attachmentPreviewName}
                          numberOfLines={1}>
                          {pendingAttachment.name}
                        </Text>
                        <Text style={styles.attachmentPreviewSize}>
                          {formatFileSize(pendingAttachment.size)}
                        </Text>
                      </View>
                      <TouchableOpacity
                        onPress={() => setPendingAttachment(null)}
                        hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}>
                        <CancelIcon width={28} height={28} />
                      </TouchableOpacity>
                    </View>
                  )}

                  <InputToolbar
                    {...props}
                    containerStyle={styles.toolbar}
                    renderComposer={() => (
                      <View style={styles.composerRow}>
                        <TouchableOpacity
                          activeOpacity={0.7}
                          onPress={handleAttachPress}
                          hitSlop={{top: 10, bottom: 10, left: 10, right: 10}}
                          style={styles.attachButton}>
                          <MaterialCommunityIcons
                            name="paperclip"
                            size={RFPercentage(2.5)}
                            color={
                              pendingAttachment
                                ? Colors.gradient1
                                : Colors.warmGray400
                            }
                          />
                        </TouchableOpacity>
                        <TextInput
                          style={styles.customTextInput}
                          placeholder="Type a message"
                          placeholderTextColor={Colors.warmGray400}
                          value={message}
                          onChangeText={setMessage}
                          multiline={true}
                          scrollEnabled={true}
                          textAlignVertical="top"
                          editable={true}
                        />
                      </View>
                    )}
                    renderSend={() => (
                      <TouchableOpacity
                        activeOpacity={0.8}
                        style={styles.sendButton}
                        hitSlop={{top: 15, bottom: 15, left: 15, right: 15}}
                        onPress={() => {
                          onSend([
                            {
                              _id: `${Date.now()}`,
                              text: message,
                              user: {
                                _id: senderId,
                                name: senderName,
                              },
                              createdAt: new Date(),
                            },
                          ]);
                        }}>
                        {(
                          <Feather
                            name="send"
                            size={RFPercentage(2.5)}
                            color={Colors.gradient1}
                          />
                        )}
                      </TouchableOpacity>
                    )}
                  />
                </View>
              )}
              renderAvatar={props => {
                const isReceiver = props.currentMessage.user._id !== senderId;
                if (!isReceiver) return null;
                return receiverProfile ? (
                  <Image
                    source={{uri: receiverProfile}}
                    style={{
                      width: RFPercentage(4.5),
                      height: RFPercentage(4.5),
                      borderRadius: RFPercentage(50),
                      borderWidth: 1,
                      borderColor: Colors.primaryText,
                    }}
                  />
                ) : (
                  <View
                    style={{
                      width: RFPercentage(5),
                      height: RFPercentage(5),
                      borderRadius: RFPercentage(50),
                      backgroundColor: Colors.coolGray300,
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderWidth: 1,
                      borderColor: Colors.warmGray350,
                    }}>
                    <Text
                      style={{
                        color: Colors.primaryText,
                        fontSize: RFPercentage(1.9),
                        fontFamily: 'Poppins_600SemiBold',
                      }}>
                      {receiverInitials || '?'}
                    </Text>
                  </View>
                );
              }}
            />
          </ImageBackground>
        </View>
      </View>
    <ImageView
      images={viewingImage ? [{uri: viewingImage}] : []}
      imageIndex={0}
      visible={!!viewingImage}
      onRequestClose={() => setViewingImage(null)}
    />
    <AttachmentPickerCard
      visible={showAttachPicker}
      onClose={() => setShowAttachPicker(false)}
      onPickImage={handlePickImage}
      onPickDocument={handlePickDocument}
    />
    <GalleryPermissionSheet
      visible={isGalleryPermissionSheetVisible}
      onClose={closeGalleryPermissionSheet}
    />
  </>
  );
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  messageContainer: {
    flex: 1,
    width: '100%',
    paddingTop: RFPercentage(1),
    // paddingHorizontal: RFPercentage(2),
  },
  loadMessages: {
    backgroundColor: Colors.gradient1,
    padding: RFPercentage(1.3),
    borderRadius: RFPercentage(100),
    alignSelf: 'center',
    marginBottom: 10,
    paddingHorizontal: RFPercentage(2.6),
  },
  customTextInput: {
    color: Colors.inputTextColor,
    fontSize: RFPercentage(1.9),
    flex: 1,
    textAlignVertical: 'top',
    fontFamily: Fonts.fontRegular,
    paddingVertical: 0,
    marginVertical: 0,
    lineHeight: RFPercentage(3),
  },
  composerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '90%',
  },
  attachButton: {
    marginRight: RFPercentage(1),
  },
  sendButton: {
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: RFPercentage(100),
    position: 'absolute',
    right: RFPercentage(0),
    top: Platform.OS === 'android' ? RFPercentage(0.3) : 0,
    zIndex: 999,
  },

  noProfileContainer: {
    width: RFPercentage(6),
    height: RFPercentage(6),
    marginLeft: RFPercentage(2),
    borderWidth: RFPercentage(0.2),
    borderColor: Colors.gradient1,
    borderRadius: RFPercentage(100),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.grayBorderOverlay30,
  },
  profileContainer: {
    width: '100%',
    height: RFPercentage(8),
    marginTop: RFPercentage(7),
    justifyContent: 'center',
    borderBottomWidth: 1,
    borderBottomColor: Colors.coolGray250,
    alignSelf: 'center',
    paddingBottom: RFPercentage(1),
  },
  inner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: RFPercentage(2),
  },
  receiverTapArea: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  profile: {
    width: RFPercentage(6),
    height: RFPercentage(6),
    marginLeft: RFPercentage(2),
    borderWidth: 2,
    borderColor: Colors.gradient1,
  },
  noProfile: {
    color: Colors.gradient1,
    fontFamily: Fonts.semiBold,
    fontSize: RFPercentage(2.1),
  },
  receiverName: {
    color: Colors.primaryText,
    fontFamily: Fonts.fontMedium,
    fontSize: RFPercentage(1.9),
    marginLeft: RFPercentage(2),
  },
  toolbar: {
    borderWidth: RFPercentage(0.1),
    borderRadius: RFPercentage(3),
    maxHeight: RFPercentage(18),
    justifyContent: 'center',
    paddingHorizontal: RFPercentage(1.7),
    borderTopWidth: RFPercentage(0.1),
    alignSelf: 'center',
    width: '90%',
    backgroundColor: Colors.silverOverlay50,
    borderColor: Colors.warmGrayOverlay90,
    borderTopColor: Colors.warmGrayOverlay90,
    bottom: Platform.OS === 'ios' ? RFPercentage(1) : 0,
    paddingVertical: RFPercentage(1.4),
  },
  // Attachment preview (above input)
  attachmentPreview: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.silverOverlay50,
    width: 350,
    height: 65,
    alignSelf: 'center',
    marginBottom: RFPercentage(2),
    paddingHorizontal: RFPercentage(1.5),
    borderRadius: RFPercentage(1.5),
    borderWidth: 1,
    borderColor: Colors.warmGrayOverlay90,
  },
  attachmentPreviewInfo: {
    flex: 1,
    marginLeft: RFPercentage(1),
    marginRight: RFPercentage(1),
  },
  attachmentPreviewName: {
    color: Colors.primaryText,
    fontFamily: Fonts.fontMedium,
    fontSize: RFPercentage(1.6),
  },
  attachmentPreviewSize: {
    color: Colors.secondaryText,
    fontFamily: Fonts.fontRegular,
    fontSize: RFPercentage(1.3),
    marginTop: 2,
  },
  // Upload progress
  uploadProgressContainer: {
    marginHorizontal: '5%',
    marginBottom: RFPercentage(0.8),
  },
  uploadProgressBar: {
    height: 3,
    backgroundColor: Colors.coolGray200,
    borderRadius: 2,
    overflow: 'hidden',
  },
  uploadProgressFill: {
    height: '100%',
    backgroundColor: Colors.gradient1,
  },
  uploadProgressText: {
    color: Colors.secondaryText,
    fontFamily: Fonts.fontRegular,
    fontSize: RFPercentage(1.2),
    marginTop: 2,
    textAlign: 'center',
  },
  attachmentPreviewImage: {
    width: 40,
    height: 40,
    borderRadius: RFPercentage(0.8),
  },

});

export default Chat;
