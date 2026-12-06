// Testlerde https://www.youtube.com/iframe_api yerine sunulan sahte oynatıcı.
// Zaman gerçek saatle ilerler; window.__fakeSpeed ile hızlandırılabilir.
(function () {
  var State = { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 };
  function Player(element, options) {
    this.events = (options && options.events) || {};
    this.state = State.CUED;
    this.base = 0;
    this.startedAt = null;
    this.rate = 1;
    this.duration = 300;
    window.__fakePlayers = (window.__fakePlayers || []).concat(this);
    var self = this;
    setTimeout(function () {
      if (self.events.onReady) self.events.onReady({ target: self });
    }, 30);
  }
  Player.prototype.speed = function () {
    return this.rate * (window.__fakeSpeed || 1);
  };
  Player.prototype.now = function () {
    if (this.startedAt === null) return this.base;
    var t = this.base + ((performance.now() - this.startedAt) / 1000) * this.speed();
    if (t >= this.duration) {
      this.base = this.duration;
      this.startedAt = null;
      this.setState(State.ENDED);
      return this.duration;
    }
    return t;
  };
  Player.prototype.setState = function (s) {
    this.state = s;
    if (this.events.onStateChange) this.events.onStateChange({ data: s, target: this });
  };
  Player.prototype.playVideo = function () {
    if (this.startedAt === null) this.startedAt = performance.now();
    this.setState(State.PLAYING);
  };
  Player.prototype.pauseVideo = function () {
    this.base = this.now();
    this.startedAt = null;
    this.setState(State.PAUSED);
  };
  Player.prototype.seekTo = function (t) {
    var playing = this.startedAt !== null;
    this.base = Math.max(0, Math.min(this.duration, t));
    this.startedAt = playing ? performance.now() : null;
  };
  Player.prototype.getCurrentTime = function () {
    return this.now();
  };
  Player.prototype.getDuration = function () {
    return this.duration;
  };
  Player.prototype.getPlayerState = function () {
    return this.state;
  };
  Player.prototype.getPlaybackRate = function () {
    return this.rate;
  };
  Player.prototype.setPlaybackRate = function (r) {
    this.base = this.now();
    if (this.startedAt !== null) this.startedAt = performance.now();
    this.rate = r;
  };
  Player.prototype.destroy = function () {};
  window.YT = { Player: Player, PlayerState: State, loaded: 1 };
  setTimeout(function () {
    if (window.onYouTubeIframeAPIReady) window.onYouTubeIframeAPIReady();
  }, 0);
})();
