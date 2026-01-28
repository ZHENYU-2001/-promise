const PENDING = 'pending' //初始状态
const FULFILLED = 'fulfilled' //成功状态
const REJECTED = 'rejected' //失败状态

/**
 * 
 * @param {Function} callback 需要加入微任务队列的函数 
 */
function runMicroTask(callback) {
  if (typeof process === 'object' && typeof process.nextTick === 'function') {
    // Node.js环境
    process.nextTick(callback)
  } else if (typeof MutationObserver !== 'undefined') {
    // 浏览器环境
    const textNode = document.createTextNode('')
    const observer = new MutationObserver(() => {
      callback()
    })
    observer.observe(textNode, { characterData: true })
    textNode.data = '1' //触发变更
  } else {
    setTimeout(callback)
  }
}


//满足A+规范就认为是一个promise
function isPromise(obj) {
  return !!(obj && typeof obj == 'object' && typeof obj.then === 'function')
}


class MyPromise {
  /**
   * 创建一个promise
   * @param {Function} executor 任务执行器，立即执行 
   */
  constructor(executor) {
    this._state = PENDING
    this._value = undefined //存储成功的数据
    this._handlers = [] //存储then的回调函数
    try {
      //同步代码执行中如果报错，则捕获错误并标记为失败
      executor(this._resolve.bind(this), this._reject.bind(this))
    } catch (error) {
      this._reject(error)
    }
  }

  /**
   * MyPromise.resolve 方法返回一个以给定值解析后的 Promise 对象。
   * @param {*} value  如果value是一个es6的promise，则返回该promise，如果value是一个thenable对象，则返回一个以thenable对象返回的promise，否则返回一个以value为参数的promise
   * @returns Promise
   */
  static resolve(value) {
    if (value instanceof MyPromise) {
      return value
    }
    return new MyPromise((resolve, reject) => {
      if (isPromise(value)) {
        value.then(
          (result) => resolve(result),
          (error) => reject(error)
        )
      } else {
        resolve(value)
      }
    })
  }

  /**
   * MyPromise.reject 方法返回一个带有拒绝原因的 Promise 对象。
   * @param {*} reason 
   * @returns Promise
   */
  static reject(reason) {
    return new MyPromise((resolve, reject) => {
      reject(reason)
    })
  }


  /**
 * 得到一个新的promise, 只有当所有的promises都成功时才成功，否则失败,且失败原因是第一个失败的promise的失败原因
 * @param {Iterable} promises
 * @returns 返回一个新的promise, 只有当所有的promises都成功时才成功，否则失败,且失败原因是第一个失败的promise的失败原因
 */
  static all(promises) {
    return new MyPromise((resolve, reject) => {
      try {
        // 1. 校验入参是否为可迭代对象
        if (typeof promises[Symbol.iterator] !== 'function') {
          throw new TypeError(`${typeof promises} ${promises} is not iterable (cannot read property Symbol(Symbol.iterator))`);
        }

        const results = [];
        let fulfilledCount = 0;
        let isSettled = false; // 防止多次resolve/reject
        const promiseArray = Array.from(promises); // 统一转为数组
        const total = promiseArray.length;

        // 2. 空可迭代对象直接resolve
        if (total === 0) {
          resolve(results);
          return;
        }

        // 3. 遍历处理每个Promise
        for (const [index, p] of promiseArray.entries()) {
          MyPromise.resolve(p).then(
            value => {
              if (isSettled) return;

              results[index] = value;
              fulfilledCount++;
              if (fulfilledCount === total) {
                isSettled = true;
                resolve(results);
              }
            },
            reason => {
              if (isSettled) return;

              isSettled = true;
              reject(reason);
            }
          );
        }
      } catch (error) {
        reject(error);
      }
    });
  }

  /**
   * MyPromise.allSettled 方法返回一个在所有给定的 promise 都已被解决或拒绝后解析的 Promise 对象，且返回每个 promise 的结果。
   * @param {iterator} promises 
   * @returns 
   */
  static allSettled(promises) {
    const ps = []
    for (const p of promises) {
      ps.push(
        MyPromise.resolve(p).then(
          value => ({ status: 'fulfilled', value }),
          reason => ({ status: 'rejected', reason })
        )
      )
    }
    return MyPromise.all(ps)
  }


  /**
   * myPromise.race 方法返回一个 promise，一旦迭代器中的某个 promise 解决或拒绝，返回的 promise 就会解决或拒绝。
   * @param {iterator} promises 
   */
  static race(promises) {
    return new MyPromise((resolve, reject) => {
      for (const p of promises) {
        MyPromise.resolve(p).then(
          (data) => resolve(data),
          (reason) => reject(reason)
        )
      }
    })
  }



  /**
   * 改变状态
   * @param {String} newState 
   * @param {Any} newValue 
   */
  _changeState(newState, newValue) {
    if (this._state !== PENDING) return //状态只能从等待态变为成功或失败，不能逆转
    this._state = newState
    this._value = newValue
    this._runHandlers()  //状态变化执行队列
  }

  /**
   * 标记当前任务完成
   * @param {any} data 完成后的数据
   */
  _resolve(data) {
    // 禁止循环引用：如果 resolve 的是当前 Promise 实例，直接 reject
    if (data === this) {
      return this._reject(new TypeError('Chaining cycle detected for promise #<MyPromise>'));
    }
    // 如果是 thenable 对象，先执行其 then 方法
    if (isPromise(data)) {
      return data.then(this._resolve.bind(this), this._reject.bind(this));
    }
    // 普通值：直接变更状态
    this._changeState(FULFILLED, data);
  }

  /**
   * 标记当前任务失败
   * @param {any} reason 失败的原因
   */
  _reject(reason) {
    //只是改变状态和数据，不做其他事
    this._changeState(REJECTED, reason)
  }

  /**
   * 
   * @param {Function} executor 添加到队列里面的函数 
   * @param {String} state 在什么状态下执行该函数
   * @param {Function} resolve 让then函数返回的promise变为成功
   * @param {Function} reject 让then函数返回的promise变为失败
   */
  _pushHandler(executor, state, resolve, reject) {
    this._handlers.push({ executor, state, resolve, reject })
  }

  /**
   * 根据实际状态执行对应的回调函数
   */
  _runHandlers() {
    if (this._state === PENDING) return //等待态不执行任何回调
    while (this._handlers.length) {
      const handler = this._handlers.shift()
      this._runOneHandler(handler)
    }
  }

  /**
   * 处理一个handler
   * @param {Object} handler 
   */
  _runOneHandler(handler) {
    const { executor, state, resolve, reject } = handler
    runMicroTask(() => {
      if (this._state !== state) return //状态不匹配不执行
      if (typeof executor !== 'function') {
        //如果回调不是函数，则直接让返回的promise跟当前promise保持一致
        if (this._state === FULFILLED) {
          resolve(this._value)
        } else {
          reject(this._value)
        }
        return
      }
      try {
        const result = executor(this._value)
        if (isPromise(result)) {
          //返回值是一个promise，必须等待其状态改变后，当前then返回的promise才能跟着改变
          result.then((val) => { resolve(val) }, (reason) => { reject(reason) })
        } else {
          resolve(result)
        }
      } catch (error) {
        reject(error)
      }
    })
  }

  /**
   * promise A+规范 then 
   * 调用一次then函数就把其回调函数加入一个队列
   * @param {Function} onFulfilled 成功后的回调
   * @param {Function} onRejected 失败后的回调
   */
  then(onFulfilled, onRejected) {
    return new MyPromise((resolve, reject) => {
      this._pushHandler(onFulfilled, FULFILLED, resolve, reject)
      this._pushHandler(onRejected, REJECTED, resolve, reject)
      this._runHandlers() //状态可能已经改变，尝试执行回调
    })
  }

  /**
   * 添加一个失败的回调
   * @param {Function} onRejected 失败后的回调
   */
  catch(onRejected) {
    return this.then(null, onRejected)
  }


  /**
   * finally 不管成功失败都会执行 其返回的promise跟原promise保持一致,但如果onFinally中抛出错误则返回的promise变为失败，其值为抛出的错误
   * @param {Function} onFinally
   */
  finally(onFinally) {
    return this.then(
      (value) => {
        try {
          const finallyResult = onFinally();
          if (isPromise(finallyResult)) {
            // 显式写失败回调，逻辑更清晰
            return finallyResult.then(
              () => value,          // 成功：返回原成功值
              (err) => { throw err } // 失败：抛出新错误
            );
          }
          return value;
        } catch (error) {
          throw error; // 处理同步throw的错误
        }
      },
      (reason) => {
        try {
          const finallyResult = onFinally();
          if (isPromise(finallyResult)) {
            return finallyResult.then(
              () => { throw reason }, // 成功：抛出原错误
              (err) => { throw err }  // 失败：抛出新错误
            );
          }
          throw reason; // 非Promise：抛出原错误
        } catch (error) {
          throw error; // 处理同步throw的错误
        }
      }
    );
  }
}



const pro1 = new MyPromise((resolve, reject) => { setTimeout(() => { resolve(1) }, 3000) })
const pro2 = new MyPromise((resolve, reject) => { setTimeout(() => { resolve(2) }, 2000) })
const pro3 = new MyPromise((resolve, reject) => { setTimeout(() => { reject(3) }, 1000) })
MyPromise.race([pro1, pro2, pro3]).then(res => console.log(res)).catch(reason => console.log('reason', reason))
