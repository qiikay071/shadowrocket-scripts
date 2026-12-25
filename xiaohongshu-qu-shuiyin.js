/*
作者地址 https://github.com/RuCu6
*/
// 2025-06-09 21:55（原版 RuCu6）
// 2026-12-04 加强版：实况保存改直接赋值 + h264 兜底

const url = $request.url;
if (!$response.body) $done({});
let obj = JSON.parse($response.body);

if (/comment\/video\/download/.test(url)) {
  // 评论区视频/实况保存请求（v8：深层匹配+诊断）
  let commitsCache = null; try{commitsCache=JSON.parse($persistentStore.read("redBookCommentLivePhoto"));}catch(e){} if(!commitsCache?.livePhotos?.length){try{const _a=JSON.parse($persistentStore.read("rbCLP")); if(_a?.length) commitsCache={livePhotos:_a};}catch(e){}}
  const cacheList = commitsCache?.livePhotos || [];
  let hit = 0, targetIds = [];
  const urlKeys = ["video_url","url","master_url","download_url","play_url"];
  (function walk(node){
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) { node.forEach(walk); return; }
    const vid = node.video_id || node.videId || node.id;
    if (vid) targetIds.push(String(vid));
    const found = cacheList.find(i => String(i.videId) === String(vid));
    if (found?.videoUrl) {
      for (const k of urlKeys) if (typeof node[k] === "string" && node[k]) { node[k] = found.videoUrl; hit++; }
      if (!urlKeys.some(k => typeof node[k] === "string")) { node.video_url = found.videoUrl; hit++; }
    }
    Object.values(node).forEach(walk);
  })(obj?.data);
} else if (url.includes("/v1/note/imagefeed") || url.includes("/v2/note/feed")) {
  // 信息流 图片
  let newDatas = [];
  if (obj?.data?.[0]?.note_list?.length > 0) {
    for (let item of obj.data[0].note_list) {
      if (item?.media_save_config) {
        // 水印开关
        item.media_save_config.disable_save = false;
        item.media_save_config.disable_watermark = true;
        item.media_save_config.disable_weibo_cover = true;
      }
      if (item?.share_info?.function_entries?.length > 0) {
        // 视频下载限制
        const additem = { type: "video_download" };
        // 检查是否存在 video_download 并获取其索引
        let videoDownloadIndex = item.share_info.function_entries.findIndex((i) => i?.type === "video_download");
        if (videoDownloadIndex !== -1) {
          // 如果存在，将其移动到数组的第一个位置
          let videoDownloadEntry = item.share_info.function_entries.splice(videoDownloadIndex, 1)[0];
          item.share_info.function_entries.splice(0, 0, videoDownloadEntry);
        } else {
          // 如果不存在，在数组开头添加一个新的 video_download 对象
          item.share_info.function_entries.splice(0, 0, additem);
        }
      }
      if (item?.images_list?.length > 0) {
        for (let i of item.images_list) {
          if (i.hasOwnProperty("live_photo_file_id") && i.hasOwnProperty("live_photo")) {
            if (
              i?.live_photo_file_id &&
              i?.live_photo?.media?.video_id &&
              (i?.live_photo?.media?.stream?.h265?.[0]?.master_url || i?.live_photo?.media?.stream?.h264?.[0]?.master_url)
            ) {
              let myData = {
                file_id: i.live_photo_file_id,
                video_id: i.live_photo.media.video_id,
                url: (i.live_photo?.media?.stream?.h265?.[0]?.master_url || i.live_photo?.media?.stream?.h264?.[0]?.master_url)
              };
              newDatas.push(myData);
            }
            // 写入持久化存储
            $persistentStore.write(JSON.stringify(newDatas), "redBookLivePhoto");
          }
        }
      }
    }
  }
} else if (url.includes("/v1/note/live_photo/save")) {
  // 实况照片保存请求（加强版 2026-12-04）
  // 原版问题：itemA.url.replace(/^https?:\/\/.*\.mp4$/g, ...) 要求地址必须以 .mp4 结尾，
  // 一旦返回地址带 ?sign= 等参数就匹配不上，静默失败，水印还在。
  let livePhoto = null;
  try { livePhoto = JSON.parse($persistentStore.read("redBookLivePhoto")); } catch (e) {}
  if (obj?.data?.datas?.length > 0) {
    // 原始数据没问题，直接赋值换地址（不用正则），file_id 或 video_id 匹配都算
    if (livePhoto?.length > 0) {
      obj.data.datas.forEach((itemA) => {
        if (!itemA || typeof itemA !== "object") return;
        const hit = livePhoto.find((itemB) => itemB && (itemB.file_id === itemA.file_id || (itemA.video_id && itemB.video_id === itemA.video_id)));
        if (hit && hit.url) {
          if (typeof itemA.url === "string") itemA.url = hit.url;
          if (typeof itemA.video_url === "string") itemA.video_url = hit.url;
          if (typeof itemA.master_url === "string") itemA.master_url = hit.url;
        }
      });
    }
  } else {
    // 原始数据有问题 强制返回成功响应
    obj = { code: 0, success: true, msg: "成功", data: { datas: livePhoto } };
  }
} else if (url.includes("/v1/system/service/ui/config")) {
  // 整体 ui 配置
  if (obj?.data?.sideConfigHomepage?.componentConfig?.sidebar_config_cny_2025) {
    obj.data.sideConfigHomepage.componentConfig.sidebar_config_cny_2025 = {};
  }
  if (obj?.data?.sideConfigPersonalPage?.componentConfig?.sidebar_config_cny_2025) {
    obj.data.sideConfigPersonalPage.componentConfig.sidebar_config_cny_2025 = {};
  }
} else if (url.includes("/v1/system_service/config")) {
  // 整体配置
  const item = ["app_theme", "loading_img", "splash", "store"];
  if (obj?.data) {
    for (let i of item) {
      delete obj.data[i];
    }
  }
} else if (url.includes("/v2/note/widgets")) {
  // 详情页小部件
  const item = ["cooperate_binds", "generic", "note_next_step", "widgets_nbb", "widgets_ncb", "widgets_ndb"];
  // cooperate_binds合作品牌 note_next_step活动 widgets_nbb相关搜索
  if (obj?.data) {
    for (let i of item) {
      delete obj.data[i];
    }
  }
} else if (url.includes("/v2/system_service/splash_config")) {
  // 开屏广告
  if (obj?.data?.ads_groups?.length > 0) {
    for (let i of obj.data.ads_groups) {
      i.start_time = 3818332800; // Unix 时间戳 2090-12-31 00:00:00
      i.end_time = 3818419199; // Unix 时间戳 2090-12-31 23:59:59
      if (i?.ads?.length > 0) {
        for (let ii of i.ads) {
          ii.start_time = 3818332800; // Unix 时间戳 2090-12-31 00:00:00
          ii.end_time = 3818419199; // Unix 时间戳 2090-12-31 23:59:59
        }
      }
    }
  }
} else if (url.includes("/v2/user/followings/followfeed")) {
  // 关注页信息流 可能感兴趣的人
  if (obj?.data?.items?.length > 0) {
    // 白名单
    obj.data.items = obj.data.items.filter((i) => i?.recommend_reason === "friend_post");
  }
} else if (url.includes("/v3/note/videofeed")) {
  // 信息流 视频
  if (obj?.data?.length > 0) {
    for (let item of obj.data) {
      if (item?.media_save_config) {
        // 水印开关
        item.media_save_config.disable_save = false;
        item.media_save_config.disable_watermark = true;
        item.media_save_config.disable_weibo_cover = true;
      }
      if (item?.share_info?.function_entries?.length > 0) {
        // 视频下载限制
        const additem = { type: "video_download" };
        // 检查是否存在 video_download 并获取其索引
        let videoDownloadIndex = item.share_info.function_entries.findIndex((i) => i?.type === "video_download");
        if (videoDownloadIndex !== -1) {
          // 如果存在，将其移动到数组的第一个位置
          let videoDownloadEntry = item.share_info.function_entries.splice(videoDownloadIndex, 1)[0];
          item.share_info.function_entries.splice(0, 0, videoDownloadEntry);
        } else {
          // 如果不存在，在数组开头添加一个新的 video_download 对象
          item.share_info.function_entries.splice(0, 0, additem);
        }
      }
    }
  }
} else if (url.includes("/v4/followfeed")) {
  // 关注列表
  if (obj?.data?.items?.length > 0) {
    // recommend_user可能感兴趣的人
    obj.data.items = obj.data.items.filter((i) => !["recommend_user"]?.includes(i?.recommend_reason));
  }
} else if (/\/note\/videofeed/.test(url)) {
  // 信息流 视频
  let modDatas = [];
  let newDatas = [];
  let unlockDatas = [];
  if (obj?.data?.length > 0) {
    for (let item of obj.data) {
      if (item?.model_type === "note") {
        if (item?.id && item?.video_info_v2?.media?.stream?.h265?.[0]?.master_url || item?.video_info_v2?.media?.stream?.h264?.[0]?.master_url) {
          let myData = {
            id: item.id,
            url: item.video_info_v2.media.stream.h265?.[0]?.master_url || item.video_info_v2.media.stream.h264[0].master_url
          };
          newDatas.push(myData);
        }
        if (item?.share_info?.function_entries?.length > 0) {
          // 视频下载限制
          const additem = { type: "video_download" };
          // 检查是否存在 video_download 并获取其索引
          let videoDownloadIndex = item.share_info.function_entries.findIndex((i) => i?.type === "video_download");
          if (videoDownloadIndex !== -1) {
            // 如果存在，将其移动到数组的第一个位置
            let videoDownloadEntry = item.share_info.function_entries.splice(videoDownloadIndex, 1)[0];
            item.share_info.function_entries.splice(0, 0, videoDownloadEntry);
          } else {
            // 如果不存在，在数组开头添加一个新的 video_download 对象
            item.share_info.function_entries.splice(0, 0, additem);
          }
        }
        if (item.hasOwnProperty("ad")) {
          continue;
        } else {
          modDatas.push(item);
        }
      } else {
        continue;
      }
      obj.data = modDatas;
    }
    try{const _old=JSON.parse($persistentStore.read("redBookVideoFeed")); if(_old?.length){const _ids=new Set(newDatas.map(i=>i.id)); newDatas=newDatas.concat(_old.filter(i=>!_ids.has(i.id))).slice(0,300);}}catch(e){} $persistentStore.write(JSON.stringify(newDatas), "redBookVideoFeed");
  }
  let videoFeedUnlock = JSON.parse($persistentStore.read("redBookVideoFeedUnlock")); // 禁止保存的视频 读取持久化存储
  if (videoFeedUnlock?.gayhub === "rucu6") {
    if (obj?.data?.length > 0) {
      for (let item of obj.data) {
        if (item?.id && item?.video_info_v2?.media?.stream?.h265?.[0]?.master_url || item?.video_info_v2?.media?.stream?.h264?.[0]?.master_url) {
          let myData = {
            id: item.id,
            url: item.video_info_v2.media.stream.h265?.[0]?.master_url || item.video_info_v2.media.stream.h264[0].master_url
          };
          unlockDatas.push(myData);
        }
      }
    }
    $persistentStore.write(JSON.stringify(unlockDatas), "redBookVideoFeedUnlock"); // 禁止保存的视频 写入持久化存储
  }
} else if (/note\/comment\/list/.test(url)) {
  // 处理评论区实况照片
  replaceRedIdWithFmz200(obj.data);
  let livePhotos = [];
  let note_id = "";
  if (obj?.data?.comments?.length > 0) {
    note_id = obj.data.comments[0].note_id;
    for (const comment of obj.data.comments) {
      // comment_type: 0-文字，2-图片/live，3-表情包
      if (comment?.comment_type === 3) {
        comment.comment_type = 2;
      }
      if (comment?.media_source_type === 1) {
        comment.media_source_type = 0;
      }
      if (comment?.pictures?.length > 0) {
        for (const picture of comment.pictures) {
          if (picture?.video_id) {
            const picObj = JSON.parse(picture.video_info);
            const _mu = picObj?.stream?.h265?.[0]?.master_url || picObj?.stream?.h264?.[0]?.master_url;
            if (_mu) {
              const videoData = {
                videId: picture.video_id,
                videoUrl: _mu
              };
              livePhotos.push(videoData);
            }
          }
        }
      }
      if (comment?.sub_comments?.length > 0) {
        for (const sub_comment of comment.sub_comments) {
          if (comment?.comment_type === 3) {
            comment.comment_type = 2;
          }
          if (comment?.media_source_type === 1) {
            comment.media_source_type = 0;
          }
          if (sub_comment?.pictures?.length > 0) {
            for (const picture of sub_comment.pictures) {
              if (picture?.video_id) {
                const picObj = JSON.parse(picture.video_info);
                const _mu = picObj?.stream?.h265?.[0]?.master_url || picObj?.stream?.h264?.[0]?.master_url;
                if (_mu) {
                  const videoData = {
                    videId: picture.video_id,
                    videoUrl: _mu
                  };
                  livePhotos.push(videoData);
                }
              }
            }
          }
        }
      }
    }
  }
  
  // v8 深层扫描：评论视频结构可能不在 pictures 里，全对象找 video_id+master_url
  (function deepScan(node){
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) { node.forEach(deepScan); return; }
    let mu = null;
    try {
      const vi = typeof node.video_info === "string" ? JSON.parse(node.video_info) : node.video_info;
      mu = vi?.stream?.h265?.[0]?.master_url || vi?.stream?.h264?.[0]?.master_url
        || node.media?.stream?.h265?.[0]?.master_url || node.media?.stream?.h264?.[0]?.master_url
        || node.stream?.h265?.[0]?.master_url || node.stream?.h264?.[0]?.master_url
        || (typeof node.master_url === "string" ? node.master_url : null);
    } catch(e) {}
    const vid = node.video_id || node.videId;
    if (vid && mu && !livePhotos.some(i => String(i.videId) === String(vid))) livePhotos.push({videId: vid, videoUrl: mu});
    Object.values(node).forEach(deepScan);
  })(obj?.data);
  if (livePhotos?.length > 0) {
    let commitsRsp = { noteId: note_id, livePhotos: livePhotos };
    try { const _c = JSON.parse($persistentStore.read("redBookCommentLivePhoto")); if (_c?.livePhotos?.length) commitsRsp.livePhotos = deduplicateLivePhotos(_c.livePhotos.concat(livePhotos)).slice(-200); } catch(e) {}
    const _w1=$persistentStore.write(JSON.stringify(commitsRsp), "redBookCommentLivePhoto"); const _w2=$persistentStore.write(JSON.stringify(commitsRsp.livePhotos), "rbCLP"); const _rb=$persistentStore.read("rbCLP"); 
  }
} else if (url.includes("/v5/recommend/user/follow_recommend")) {
  // 用户详情页 你可能感兴趣的人
  if (obj?.data?.title === "你可能感兴趣的人" && obj?.data?.rec_users?.length > 0) {
    obj.data = {};
  }
} else if (url.includes("/v6/homefeed")) {
  if (obj?.data?.length > 0) {
    // 信息流广告
    let newItems = [];
    for (let item of obj.data) {
      if (item?.model_type === "live_v2") {
        // 信息流-直播
        continue;
      } else if (item.hasOwnProperty("ads_info")) {
        // 信息流-赞助
        continue;
      } else if (item.hasOwnProperty("card_icon")) {
        // 信息流-带货
        continue;
      } else if (item.hasOwnProperty("note_attributes")) {
        // 信息流-带货
        continue;
      } else if (item?.note_attributes?.includes("goods")) {
        // 信息流-商品
        continue;
      } else {
        if (item?.related_ques) {
          delete item.related_ques;
        }
        newItems.push(item);
      }
    }
    obj.data = newItems;
  }
} else if (/\/note\/video\/save/.test(url)) {
  // 视频保存请求
  let videoFeed = JSON.parse($persistentStore.read("redBookVideoFeed")); // 普通视频 读取持久化存储
  let videoFeedUnlock = JSON.parse($persistentStore.read("redBookVideoFeedUnlock")); // 禁止保存的视频 读取持久化存储
  if (obj?.data?.note_id && videoFeed?.length > 0) {
    for (let item of videoFeed) {
      if (item.id === obj.data.note_id) {
        obj.data.download_url = item.url;
      }
    }
  }
  if (obj?.data?.note_id && videoFeedUnlock?.length > 0) {
    if (obj?.data?.disable === true && obj?.data?.msg) {
      delete obj.data.disable;
      delete obj.data.msg;
      obj.data.download_url = "";
      obj.data.status = 2;
      for (let item of videoFeedUnlock) {
        if (item.id === obj.data.note_id) {
          obj.data.download_url = item.url;
        }
      }
    }
  }
  videoFeedUnlock = { gayhub: "rucu6" };
  $persistentStore.write(JSON.stringify(videoFeedUnlock), "redBookVideoFeedUnlock");
} else if (url.includes("/v10/search/notes")) {
  // 搜索结果
  if (obj?.data?.items?.length > 0) {
    obj.data.items = obj.data.items.filter((i) => i?.model_type === "note");
  }
} else {
  $done({});
}

$done({ body: JSON.stringify(obj) });

function deduplicateLivePhotos(livePhotos) {
  const seen = new Map();
  livePhotos = livePhotos.filter((item) => {
    if (seen.has(item.videId)) {
      return false;
    }
    seen.set(item.videId, true);
    return true;
  });
  return livePhotos;
}

function replaceRedIdWithFmz200(obj) {
  if (Array.isArray(obj)) {
    obj.forEach((item) => replaceRedIdWithFmz200(item));
  } else if (typeof obj === "object" && obj !== null) {
    if ("red_id" in obj) {
      obj.fmz200 = obj.red_id; // 创建新属性fmz200
      delete obj.red_id; // 删除旧属性red_id
    }
    Object.keys(obj).forEach((key) => {
      replaceRedIdWithFmz200(obj[key]);
    });
  }
}
